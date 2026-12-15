# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "c3c431ec-4e5e-42be-bf7f-f8c338b57e92",
# META       "default_lakehouse_name": "LH_Gold",
# META       "default_lakehouse_workspace_id": "e1d71b26-153a-4bee-b3dc-268e88b35967",
# META       "known_lakehouses": [
# META         {
# META           "id": "c3c431ec-4e5e-42be-bf7f-f8c338b57e92"
# META         },
# META         {
# META           "id": "c1a8d81c-d212-4414-a69b-31135da35739"
# META         }
# META       ]
# META     }
# META   }
# META }

# MARKDOWN ********************

# # NB_Gold_Seed_Facts
# **What it does:** saves the SQL that builds each Gold fact into the control table `WH_Config.config.gold_control`. `NB_Gold_Table` reads that table and runs the SQL, so this notebook is the source of truth for the SQL (it is kept in Git).
# 
# **How to use**
# 1. Run the first code cell (`%run NB_Gold_Seed_Common`). It loads the helper `seed_gold_table`.
# 2. Run the cell of one table to save only that table, or run all cells to save every table.
# 3. To try a builder first, add `preview=True` to the call: it shows 20 rows and saves nothing.
# 
# **To add a table:** copy a table's cell, change its name, key, grain and SQL, then run it. No pipeline change is needed.
# 
# Every dimension has an extra row with key -1 (Unknown). A fact row with a missing key uses -1.


# MARKDOWN ********************

# ## Setup
# Loads the helper `seed_gold_table` from `NB_Gold_Seed_Common`.


# CELL ********************

%run NB_Gold_Seed_Common

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## FactArrears
# One row per portfolio, property, tenant, charge code and month: the unpaid balance split by age (0-30, 31-60, 61-90, over 90 days) plus prepays. `TotalBalance` and `PastDueOver30` are sums of those buckets. If a tenant has several leases, one is picked (current first, then past, then the newest start), so rows are never doubled.
# 
# **Built from:** `fact_tenantaging`, `dim_lease`, `dim_chargetype`, `dim_property`, `dim_database`
# 
# **Key:** portfolio, property, lease, tenant, charge code, month


# CELL ********************

seed_gold_table(
    target_table="FactArrears",
    object_type="FACT",
    build_level=2,
    business_key="PortfolioKey,PropertyKey,LeaseKey,TenantId,ChargeCodeKey,MonthKey",
    source_tables="property_scope,fact_tenantaging,dim_lease,dim_chargetype,dim_property,dim_database",
    grain="One row per portfolio, property, tenant, charge code, and month-end",
    load_enabled=True,
    builder_sql="""\
WITH port_map AS (
    SELECT
        d._portfolio,
        CAST(COALESCE(MAX(c.database_id), MAX(CAST(ABS(d.DatabaseId) / 100000000000 AS BIGINT))) AS BIGINT) AS PortfolioKey
    FROM LH_Silver.dbo.dim_database d
    LEFT JOIN cfg_portfolio c
        ON c.portfolio_id = d._portfolio
    GROUP BY d._portfolio
),
lease_pick AS (
    SELECT
        TenantId,
        LeaseId,
        ROW_NUMBER() OVER (
            PARTITION BY TenantId
            ORDER BY CASE WHEN LeaseStatus = 'Current' THEN 0 WHEN LeaseStatus = 'Past' THEN 1 ELSE 2 END,
                     LeaseStartDate DESC,
                     LeaseId DESC
        ) AS rn
    FROM LH_Silver.dbo.dim_lease
)
SELECT
    COALESCE(pm.PortfolioKey, CAST(-1 AS BIGINT)) AS PortfolioKey,
    COALESCE(ps.PropertyKey, CAST(-1 AS BIGINT)) AS PropertyKey,
    COALESCE(lp.LeaseId, CAST(-1 AS BIGINT)) AS LeaseKey,
    f.TenantId,
    COALESCE(cc.ChargeCodeId, CAST(-1 AS BIGINT)) AS ChargeCodeKey,
    COALESCE(CAST(DATE_FORMAT(f.Month, 'yyyyMM') AS INT), -1) AS MonthKey,
    f.Month AS MonthDate,
    f.`0_30` AS Aging_0_30,
    f.`31_60` AS Aging_31_60,
    f.`61_90` AS Aging_61_90,
    f.Over_90,
    f.Prepays,
    (COALESCE(f.`0_30`, 0) + COALESCE(f.`31_60`, 0) + COALESCE(f.`61_90`, 0) + COALESCE(f.Over_90, 0)) AS TotalBalance,
    (COALESCE(f.`31_60`, 0) + COALESCE(f.`61_90`, 0) + COALESCE(f.Over_90, 0)) AS PastDueOver30,
    COALESCE(f.IsCurrentTenant, false) AS IsCurrentTenant,
    f._portfolio,
    f._run_id
FROM LH_Silver.dbo.fact_tenantaging f
LEFT JOIN port_map pm
    ON pm._portfolio = f._portfolio
LEFT JOIN property_scope ps
    ON ps.PropertyId = f.PropertyId
LEFT JOIN lease_pick lp
    ON lp.TenantId = f.TenantId
    AND lp.rn = 1
LEFT JOIN LH_Silver.dbo.dim_chargetype cc
    ON cc.ChargeCodeId = f.ChargeCodeId
-- BR-14 exclusion list and BR-20 manager change (see property_scope)
WHERE NOT COALESCE(ps.is_excluded, false)
  AND (ps.valid_from IS NULL OR f.Month >= ps.valid_from)
  AND (ps.valid_to IS NULL OR f.Month <= ps.valid_to)""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## FactFinancial
# One row per portfolio, property, account, book, month and amount type (Actual or Budget). Only the reporting books of each portfolio are kept (from `config.portfolio_book`); cash books are left out. `SignedAmount` is the Silver amount; `DisplayedAmount` flips its sign for accounts marked negate in the `kw_is` tree. `IsUnmapped` marks accounts that are not in the tree.
# 
# **Built from:** `fact_financialmeasures`, `dim_book`, `dim_account`, `dim_accounttree`, `dim_accounttreeaccount`, `dim_property`, `dim_database`, `cfg_portfolio_book`
# 
# **Key:** portfolio, property, account, book, month, amount type


# CELL ********************

seed_gold_table(
    target_table="FactFinancial",
    object_type="FACT",
    build_level=2,
    business_key="PortfolioKey,PropertyKey,AccountKey,BookKey,MonthKey,AmountType",
    source_tables="property_scope,fact_financialmeasures,dim_book,dim_account,dim_accounttree,dim_accounttreeaccount,dim_property,dim_database",
    grain="One row per portfolio, property, account, book, month, and reporting AmountType (Actual or Budget)",
    load_enabled=True,
    builder_sql="""\
WITH port_map AS (
    SELECT
        d._portfolio,
        CAST(COALESCE(MAX(c.database_id), MAX(CAST(ABS(d.DatabaseId) / 100000000000 AS BIGINT))) AS BIGINT) AS PortfolioKey
    FROM LH_Silver.dbo.dim_database d
    LEFT JOIN cfg_portfolio c
        ON c.portfolio_id = d._portfolio
    GROUP BY d._portfolio
),
acct_neg AS (
    SELECT
        ata.AccountId,
        MAX(CASE WHEN LOWER(COALESCE(t.Negate, 'false')) = 'true' THEN 1 ELSE 0 END) = 1 AS NegateFlag
    FROM LH_Silver.dbo.dim_accounttreeaccount ata
    JOIN LH_Silver.dbo.dim_accounttree t
        ON t.AccountTreeDetailId = ata.AccountTreeDetailId
    WHERE LOWER(t.AccountTreeCode) = 'kw_is'
    GROUP BY ata.AccountId
)
SELECT
    COALESCE(pm.PortfolioKey, CAST(-1 AS BIGINT)) AS PortfolioKey,
    COALESCE(ps.PropertyKey, CAST(-1 AS BIGINT)) AS PropertyKey,
    COALESCE(a.AccountId, CAST(-1 AS BIGINT)) AS AccountKey,
    COALESCE(b.BookId, CAST(-1 AS BIGINT)) AS BookKey,
    COALESCE(CAST(DATE_FORMAT(f.Month, 'yyyyMM') AS INT), -1) AS MonthKey,
    f.Month AS MonthDate,
    f.AmountType,
    f.Amount AS SignedAmount,
    COALESCE(an.NegateFlag, false) AS NegateFlag,
    CASE
        WHEN COALESCE(an.NegateFlag, false) THEN -f.Amount
        ELSE f.Amount
    END AS DisplayedAmount,
    (an.AccountId IS NULL) AS IsUnmapped,
    f._portfolio,
    f._run_id
FROM LH_Silver.dbo.fact_financialmeasures f
JOIN LH_Silver.dbo.dim_book b
    ON b.BookId = f.BookId
JOIN (
    SELECT DISTINCT portfolio_id, amount_type, LOWER(TRIM(book)) AS book
    FROM cfg_portfolio_book
) pb
    ON pb.portfolio_id = f._portfolio
    AND pb.amount_type = f.AmountType
    AND pb.book = LOWER(TRIM(b.Book))
LEFT JOIN port_map pm
    ON pm._portfolio = f._portfolio
LEFT JOIN property_scope ps
    ON ps.PropertyId = f.PropertyId
LEFT JOIN LH_Silver.dbo.dim_account a
    ON a.AccountId = f.AccountId
LEFT JOIN acct_neg an
    ON an.AccountId = f.AccountId
WHERE f.AmountType IN ('Actual', 'Budget')
  AND b.BookId IS NOT NULL
  AND ABS(b.BookId) % 10 <> 0
  AND LOWER(TRIM(b.Book)) <> 'cash'
-- BR-14 exclusion list and BR-20 manager change (see property_scope)
  AND NOT COALESCE(ps.is_excluded, false)
  AND (ps.valid_from IS NULL OR f.Month >= ps.valid_from)
  AND (ps.valid_to IS NULL OR f.Month <= ps.valid_to)""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## FactLeaseActivity
# One row per portfolio, property, unit, lease, month and lease event (for example New or Renewal), with the rent, the previous rent and the trade-out percentage. `IsTradeOutEligible` marks New and Renewal rows that have both a rent and a previous rent; `IsInTradeOutBand` marks trade-outs between -30% and +30%.
# 
# **Built from:** `fact_leasemeasures`, `dim_lease`, `dim_unit`, `dim_property`, `dim_database`
# 
# **Key:** portfolio, property, unit, lease, month, lease event


# CELL ********************

seed_gold_table(
    target_table="FactLeaseActivity",
    object_type="FACT",
    build_level=2,
    business_key="PortfolioKey,PropertyKey,UnitKey,LeaseKey,MonthKey,LeaseEvent",
    source_tables="property_scope,fact_leasemeasures,dim_lease,dim_unit,dim_property,dim_database",
    grain="One row per portfolio, property, unit, lease, month, and lease event",
    load_enabled=True,
    builder_sql="""\
WITH port_map AS (
    SELECT
        d._portfolio,
        CAST(COALESCE(MAX(c.database_id), MAX(CAST(ABS(d.DatabaseId) / 100000000000 AS BIGINT))) AS BIGINT) AS PortfolioKey
    FROM LH_Silver.dbo.dim_database d
    LEFT JOIN cfg_portfolio c
        ON c.portfolio_id = d._portfolio
    GROUP BY d._portfolio
),
base AS (
    SELECT
        COALESCE(pm.PortfolioKey, CAST(-1 AS BIGINT)) AS PortfolioKey,
        COALESCE(ps.PropertyKey, CAST(-1 AS BIGINT)) AS PropertyKey,
        COALESCE(u.UnitId, CAST(-1 AS BIGINT)) AS UnitKey,
        COALESCE(l.LeaseId, CAST(-1 AS BIGINT)) AS LeaseKey,
        COALESCE(CAST(DATE_FORMAT(f.Month, 'yyyyMM') AS INT), -1) AS MonthKey,
        f.Month AS MonthDate,
        f.LeaseEvent,
        f.Rent,
        f.MonthlyConcessionAmount,
        (f.Rent + COALESCE(f.MonthlyConcessionAmount, 0)) AS EffectiveRent,
        f.PreviousRent,
        f.PreviousMonthlyConcessionAmount,
        (f.PreviousRent + COALESCE(f.PreviousMonthlyConcessionAmount, 0)) AS PreviousEffectiveRent,
        (f.LeaseEvent IN ('New', 'Renewal') AND COALESCE(f.Rent, 0) > 0 AND COALESCE(f.PreviousRent, 0) > 0) AS IsTradeOutEligible,
        CASE
            WHEN f.LeaseEvent IN ('New', 'Renewal')
             AND COALESCE(f.Rent, 0) > 0
             AND COALESCE(f.PreviousRent, 0) > 0
             AND (f.PreviousRent + COALESCE(f.PreviousMonthlyConcessionAmount, 0)) > 0
            THEN CAST(
                (f.Rent + COALESCE(f.MonthlyConcessionAmount, 0))
                / (f.PreviousRent + COALESCE(f.PreviousMonthlyConcessionAmount, 0)) - 1
                AS DECIMAL(12,6)
            )
            ELSE CAST(NULL AS DECIMAL(12,6))
        END AS LeaseTradeOutPct,
        f.HasNotice,
        f.HasRenewal,
        TRY_CAST(f.PreviousLeaseTerm AS INT) AS PreviousLeaseTerm,
        TRY_CAST(f.LeaseArea AS DECIMAL(10,2)) AS LeaseArea,
        f.ConcessionOutlier,
        f.RentGrowthOutlier,
        COALESCE(u.IsResidential, false) AS IsResidential,
        f.TenantId,
        f.PreviousTenantId,
        f._portfolio,
        f._run_id
    FROM LH_Silver.dbo.fact_leasemeasures f
    LEFT JOIN port_map pm
        ON pm._portfolio = f._portfolio
    LEFT JOIN property_scope ps
        ON ps.PropertyId = f.PropertyId
    LEFT JOIN LH_Silver.dbo.dim_unit u
        ON u.UnitId = f.UnitId
    LEFT JOIN LH_Silver.dbo.dim_lease l
        ON l.LeaseId = f.LeaseId
    -- BR-14 exclusion list and BR-20 manager change (see property_scope)
    WHERE NOT COALESCE(ps.is_excluded, false)
      AND (ps.valid_from IS NULL OR f.Month >= ps.valid_from)
      AND (ps.valid_to IS NULL OR f.Month <= ps.valid_to)
)
SELECT
    PortfolioKey,
    PropertyKey,
    UnitKey,
    LeaseKey,
    MonthKey,
    MonthDate,
    LeaseEvent,
    Rent,
    MonthlyConcessionAmount,
    EffectiveRent,
    PreviousRent,
    PreviousMonthlyConcessionAmount,
    PreviousEffectiveRent,
    IsTradeOutEligible,
    LeaseTradeOutPct,
    COALESCE(LeaseTradeOutPct BETWEEN -0.300000 AND 0.300000, false) AS IsInTradeOutBand,
    HasNotice,
    HasRenewal,
    PreviousLeaseTerm,
    LeaseArea,
    ConcessionOutlier,
    RentGrowthOutlier,
    IsResidential,
    TenantId,
    PreviousTenantId,
    _portfolio,
    _run_id
FROM base""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## FactUnitOccupancy
# One row per portfolio, property, unit and month: the days the unit was occupied, leased and vacant (from the unit status days), with the total days and the days in the month.
# 
# **Built from:** `fact_unitmeasures`, `dim_unit`, `dim_property`, `dim_database`
# 
# **Key:** portfolio, property, unit, month


# CELL ********************

seed_gold_table(
    target_table="FactUnitOccupancy",
    object_type="FACT",
    build_level=2,
    business_key="PortfolioKey,PropertyKey,UnitKey,MonthKey",
    source_tables="property_scope,fact_unitmeasures,dim_unit,dim_property,dim_database",
    grain="One row per portfolio, property, unit, and month aggregated from Type = Status unit-days",
    load_enabled=True,
    builder_sql="""\
WITH port_map AS (
    SELECT
        d._portfolio,
        CAST(COALESCE(MAX(c.database_id), MAX(CAST(ABS(d.DatabaseId) / 100000000000 AS BIGINT))) AS BIGINT) AS PortfolioKey
    FROM LH_Silver.dbo.dim_database d
    LEFT JOIN cfg_portfolio c
        ON c.portfolio_id = d._portfolio
    GROUP BY d._portfolio
)
SELECT
    COALESCE(pm.PortfolioKey, CAST(-1 AS BIGINT)) AS PortfolioKey,
    COALESCE(ps.PropertyKey, CAST(-1 AS BIGINT)) AS PropertyKey,
    COALESCE(u.UnitId, CAST(-1 AS BIGINT)) AS UnitKey,
    COALESCE(CAST(DATE_FORMAT(f.Month, 'yyyyMM') AS INT), -1) AS MonthKey,
    f.Month AS MonthDate,
    SUM(CASE WHEN f.Subtype IN ('Occupied','Occupied No Notice','Notice Rented','Notice Unrented') THEN COALESCE(TRY_CAST(f.Days AS DECIMAL(10,2)), 0) ELSE 0 END) AS OccupiedDays,
    SUM(CASE WHEN f.Subtype IN ('Occupied','Occupied No Notice','Notice Rented','Vacant Rented Ready','Vacant Rented Not Ready') THEN COALESCE(TRY_CAST(f.Days AS DECIMAL(10,2)), 0) ELSE 0 END) AS LeasedDays,
    SUM(CASE WHEN f.Subtype LIKE 'Vacant %' THEN COALESCE(TRY_CAST(f.Days AS DECIMAL(10,2)), 0) ELSE 0 END) AS VacantDays,
    SUM(COALESCE(TRY_CAST(f.Days AS DECIMAL(10,2)), 0)) AS TotalDays,
    MAX(TRY_CAST(f.DaysInMonth AS INT)) AS DaysInMonth,
    COALESCE(MAX(u.IsResidential), false) AS IsResidential,
    f._portfolio,
    MAX(f._run_id) AS _run_id
FROM LH_Silver.dbo.fact_unitmeasures f
LEFT JOIN port_map pm
    ON pm._portfolio = f._portfolio
LEFT JOIN property_scope ps
    ON ps.PropertyId = f.PropertyId
LEFT JOIN LH_Silver.dbo.dim_unit u
    ON u.UnitId = f.UnitId
WHERE f.Type = 'Status'
-- BR-14 exclusion list and BR-20 manager change (see property_scope)
  AND NOT COALESCE(ps.is_excluded, false)
  AND (ps.valid_from IS NULL OR f.Month >= ps.valid_from)
  AND (ps.valid_to IS NULL OR f.Month <= ps.valid_to)
GROUP BY
    COALESCE(pm.PortfolioKey, CAST(-1 AS BIGINT)),
    COALESCE(ps.PropertyKey, CAST(-1 AS BIGINT)),
    COALESCE(u.UnitId, CAST(-1 AS BIGINT)),
    COALESCE(CAST(DATE_FORMAT(f.Month, 'yyyyMM') AS INT), -1),
    f.Month,
    f._portfolio""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
