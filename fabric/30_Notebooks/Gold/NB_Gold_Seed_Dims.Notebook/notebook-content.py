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
# META       "default_lakehouse_workspace_id": "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60",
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

# # NB_Gold_Seed_Dims
# **What it does:** saves the SQL that builds each Gold dimension into the control table `WH_Config.config.gold_control`. `NB_Gold_Table` reads that table and runs the SQL, so this notebook is the source of truth for the SQL (it is kept in Git).
# 
# **How to use**
# 1. Run the first code cell (`%run NB_Gold_Seed_Common`). It loads the helper `seed_gold_table`.
# 2. Run the cell of one table to save only that table, or run all cells to save every table.
# 3. To try a builder first, add `preview=True` to the call: it shows 20 rows and saves nothing.
# 
# **Rules in the builders:** two Gold rules read the view `property_scope`, which is the first cell below: the exclusion list (BR-14) and the manager change (BR-20), configured by the Silver track (DR-09, DR-10). See `docs/confluence/Gold_rules.md`.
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

# ## property_scope
# Not a table: a view that NB_Gold_Table builds first, because the dimension and fact builders read it. It carries two Gold rules, with the config tables of DR-09 and DR-10 (Silver track).
# 
# **BR-14, exclusion list.** `is_excluded` is true for every property on `config.property_exclusion` (matched by `property_id`, or by portfolio and `property_code`). The builders drop those properties from every dimension and fact, for all months. They are not in totals, lists or the Unknown row. Silver keeps the rows, so a reversal is deleting the row and rerunning Gold.
# 
# **BR-20, manager change.** `config.property_manager` has one row per company period: `kw_property_code`, `portfolio_id`, `property_id`, `valid_from_month`, `valid_to_month` (empty = still managed). `PropertyKey` is the id of the current manager, for both companies, so the property has one key and one history. `valid_from` and `valid_to` keep each company's fact rows to its months (both inclusive). The build fails if two periods of a property overlap, or if one `property_id` has two periods.
# 
# With both config tables empty or missing, `property_scope` has one row per property, `PropertyKey` is the property's own id, nothing is excluded, and every builder gives the same result as before.
# 
# **Built from:** `dim_property`, `cfg_property_exclusion`, `cfg_property_manager`
# 
# **Key:** `PropertyId`


# CELL ********************

seed_gold_table(
    target_table="property_scope",
    object_type="VIEW",
    build_level=0,
    business_key="PropertyId",
    source_tables="dim_property,cfg_property_exclusion,cfg_property_manager",
    grain="One row per Silver property: its reporting key, the months it counts for (manager change, inclusive) and whether it is excluded",
    load_enabled=True,
    builder_sql="""\
WITH props AS (
    SELECT PropertyId, PropertyCode, _portfolio
    FROM LH_Silver.dbo.dim_property
),
periods AS (
    SELECT kw_property_code, CAST(property_id AS BIGINT) AS property_id,
           CAST(valid_from_month AS DATE) AS valid_from, CAST(valid_to_month AS DATE) AS valid_to
    FROM cfg_property_manager
),
guard AS (
    SELECT CASE WHEN COUNT(*) > 0
                THEN raise_error(concat('config.property_manager: overlapping or repeated periods, first property ', MIN(kw_property_code)))
                ELSE 0 END AS ok
    FROM (
        SELECT a.kw_property_code
        FROM periods a
        JOIN periods b
            ON a.kw_property_code = b.kw_property_code
            AND (a.property_id < b.property_id OR (a.property_id = b.property_id AND a.valid_from < b.valid_from))
            AND a.valid_from <= COALESCE(b.valid_to, DATE '9999-12-31')
            AND b.valid_from <= COALESCE(a.valid_to, DATE '9999-12-31')
        UNION ALL
        SELECT a.kw_property_code
        FROM periods a
        JOIN periods b
            ON a.property_id = b.property_id AND a.valid_from < b.valid_from
    ) AS bad
),
current_manager AS (
    SELECT kw_property_code, property_id AS PropertyKey
    FROM (
        SELECT kw_property_code, property_id,
               ROW_NUMBER() OVER (PARTITION BY kw_property_code
                                  ORDER BY COALESCE(valid_to, DATE '9999-12-31') DESC, valid_from DESC) AS rn
        FROM periods
    ) AS ranked
    WHERE rn = 1
),
excluded AS (
    SELECT CAST(property_id AS BIGINT) AS PropertyId
    FROM cfg_property_exclusion
    WHERE property_id IS NOT NULL
    UNION
    SELECT p.PropertyId
    FROM cfg_property_exclusion ex
    JOIN props p ON p._portfolio = ex.portfolio_id AND p.PropertyCode = ex.property_code
)
SELECT
    p.PropertyId,
    COALESCE(cm.PropertyKey, p.PropertyId) AS PropertyKey,
    w.valid_from,
    w.valid_to,
    (e1.PropertyId IS NOT NULL OR e2.PropertyId IS NOT NULL) AS is_excluded
FROM props p
CROSS JOIN guard g
LEFT JOIN periods w
    ON w.property_id = p.PropertyId
LEFT JOIN current_manager cm
    ON cm.kw_property_code = w.kw_property_code
LEFT JOIN excluded e1
    ON e1.PropertyId = p.PropertyId
LEFT JOIN excluded e2
    ON e2.PropertyId = COALESCE(cm.PropertyKey, p.PropertyId)
WHERE g.ok = 0""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimAccount
# One row per GL account, with its place in the `kw_is` income-statement tree (tree line, parent line, section, negate and hide flags), plus an Unknown row. Accounts that are not in the tree get the section `Unmapped accounts`. The build fails on purpose if the tree is deeper than 7 levels.
# 
# **Built from:** `dim_account`, `dim_accounttree`, `dim_accounttreeaccount`
# 
# **Key:** `AccountKey`


# CELL ********************

seed_gold_table(
    target_table="DimAccount",
    object_type="DIM",
    build_level=1,
    business_key="AccountKey",
    source_tables="dim_account,dim_accounttree,dim_accounttreeaccount",
    grain="One row per GL account (global AccountId) with flattened kw_is income-statement tree plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
WITH is_tree AS (
    SELECT *
    FROM LH_Silver.dbo.dim_accounttree
    WHERE LOWER(AccountTreeCode) = 'kw_is'
),
acct_link AS (
    SELECT
        ata.AccountId,
        ata.AccountTreeDetailId,
        ROW_NUMBER() OVER (PARTITION BY ata.AccountId ORDER BY ata.AccountTreeDetailId) AS rn
    FROM LH_Silver.dbo.dim_accounttreeaccount ata
    JOIN is_tree t
        ON t.AccountTreeDetailId = ata.AccountTreeDetailId
)
SELECT
    a.AccountId AS AccountKey,
    a.AccountCode,
    a.AccountDescription,
    a.Account AS AccountLabel,
    a.AccountType,
    a.ReportType,
    a.NormalBalance,
    a.ChartId,
    COALESCE(t.AccountTreeCode, 'UNMAPPED') AS TreeCode,
    t.AccountTreeDetailId AS TreeDetailId,
    COALESCE(t.AccountTreeDetailCode, 'UNMAPPED') AS TreeLineCode,
    COALESCE(t.AccountTreeDetailDescription, 'Unmapped accounts') AS TreeLineDescription,
    t.Type AS TreeNodeType,
    TRY_CAST(t.Indent AS INT) AS TreeIndent,
    t.TotalInto AS TotalIntoDetailId,
    p1.AccountTreeDetailCode AS ParentLineCode,
    p1.AccountTreeDetailDescription AS ParentLineDescription,
    CASE
        WHEN t.AccountTreeDetailId IS NULL THEN 'Unmapped accounts'
        WHEN p6.AccountTreeDetailId IS NOT NULL AND p6.TotalInto IS NULL THEN p5.AccountTreeDetailDescription
        WHEN p5.AccountTreeDetailId IS NOT NULL AND p5.TotalInto IS NULL THEN p4.AccountTreeDetailDescription
        WHEN p4.AccountTreeDetailId IS NOT NULL AND p4.TotalInto IS NULL THEN p3.AccountTreeDetailDescription
        WHEN p3.AccountTreeDetailId IS NOT NULL AND p3.TotalInto IS NULL THEN p2.AccountTreeDetailDescription
        WHEN p2.AccountTreeDetailId IS NOT NULL AND p2.TotalInto IS NULL THEN p1.AccountTreeDetailDescription
        WHEN p1.AccountTreeDetailId IS NOT NULL AND p1.TotalInto IS NULL THEN t.AccountTreeDetailDescription
        WHEN p6.AccountTreeDetailId IS NOT NULL THEN CAST(raise_error('kw_is tree deeper than 7 levels') AS STRING)
        ELSE COALESCE(p6.AccountTreeDetailDescription, p5.AccountTreeDetailDescription, p4.AccountTreeDetailDescription, p3.AccountTreeDetailDescription, p2.AccountTreeDetailDescription, p1.AccountTreeDetailDescription, t.AccountTreeDetailDescription)
    END AS Section,
    (LOWER(COALESCE(t.Negate, 'false')) = 'true') AS NegateFlag,
    (LOWER(COALESCE(t.Hide, 'false')) = 'true') AS HideFlag,
    (t.AccountTreeDetailId IS NOT NULL) AS IsMapped,
    a._portfolio AS PortfolioCode
FROM LH_Silver.dbo.dim_account a
LEFT JOIN acct_link al
    ON al.AccountId = a.AccountId
    AND al.rn = 1
LEFT JOIN is_tree t
    ON t.AccountTreeDetailId = al.AccountTreeDetailId
LEFT JOIN is_tree p1
    ON t.TotalInto = p1.AccountTreeDetailId
LEFT JOIN is_tree p2
    ON p1.TotalInto = p2.AccountTreeDetailId
LEFT JOIN is_tree p3
    ON p2.TotalInto = p3.AccountTreeDetailId
LEFT JOIN is_tree p4
    ON p3.TotalInto = p4.AccountTreeDetailId
LEFT JOIN is_tree p5
    ON p4.TotalInto = p5.AccountTreeDetailId
LEFT JOIN is_tree p6
    ON p5.TotalInto = p6.AccountTreeDetailId
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS AccountKey,
    'UNKNOWN' AS AccountCode,
    'Unknown' AS AccountDescription,
    'UNKNOWN - Unknown' AS AccountLabel,
    CAST(NULL AS STRING) AS AccountType,
    CAST(NULL AS STRING) AS ReportType,
    CAST(NULL AS STRING) AS NormalBalance,
    CAST(NULL AS BIGINT) AS ChartId,
    'UNKNOWN' AS TreeCode,
    CAST(NULL AS BIGINT) AS TreeDetailId,
    'UNKNOWN' AS TreeLineCode,
    'Unknown' AS TreeLineDescription,
    CAST(NULL AS STRING) AS TreeNodeType,
    CAST(NULL AS INT) AS TreeIndent,
    CAST(NULL AS BIGINT) AS TotalIntoDetailId,
    CAST(NULL AS STRING) AS ParentLineCode,
    CAST(NULL AS STRING) AS ParentLineDescription,
    'Unknown' AS Section,
    false AS NegateFlag,
    false AS HideFlag,
    false AS IsMapped,
    'UNKNOWN' AS PortfolioCode""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimBook
# One row per accounting book, with flags that say whether it is a cash book and whether it is a reporting book for Actual or for Budget (from `config.portfolio_book`), plus an Unknown row.
# 
# **Built from:** `dim_book`, `cfg_portfolio_book`
# 
# **Key:** `BookKey`


# CELL ********************

seed_gold_table(
    target_table="DimBook",
    object_type="DIM",
    build_level=1,
    business_key="BookKey",
    source_tables="dim_book",
    grain="One row per accounting book (global BookId) with BR-03/04 reporting flags plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
WITH pb AS (
    SELECT
        portfolio_id,
        LOWER(TRIM(book)) AS book,
        MAX(CASE WHEN amount_type = 'Actual' THEN 1 ELSE 0 END) = 1 AS is_actual,
        MAX(CASE WHEN amount_type = 'Budget' THEN 1 ELSE 0 END) = 1 AS is_budget
    FROM cfg_portfolio_book
    GROUP BY portfolio_id, LOWER(TRIM(book))
)
SELECT
    b.BookId AS BookKey,
    b.Book,
    b._portfolio AS PortfolioCode,
    (ABS(b.BookId) % 10 = 0 OR LOWER(TRIM(b.Book)) = 'cash') AS IsCashBook,
    (ABS(b.BookId) % 10 <> 0 AND LOWER(TRIM(b.Book)) <> 'cash' AND COALESCE(pb.is_actual, false)) AS IsReportingActualBook,
    (ABS(b.BookId) % 10 <> 0 AND LOWER(TRIM(b.Book)) <> 'cash' AND COALESCE(pb.is_budget, false)) AS IsReportingBudgetBook
FROM LH_Silver.dbo.dim_book b
LEFT JOIN pb
    ON pb.portfolio_id = b._portfolio
    AND pb.book = LOWER(TRIM(b.Book))
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS BookKey,
    'Unknown' AS Book,
    'UNKNOWN' AS PortfolioCode,
    false AS IsCashBook,
    false AS IsReportingActualBook,
    false AS IsReportingBudgetBook""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimChargeCode
# One row per charge type, plus an Unknown row.
# 
# **Built from:** `dim_chargetype`
# 
# **Key:** `ChargeCodeKey`


# CELL ********************

seed_gold_table(
    target_table="DimChargeCode",
    object_type="DIM",
    build_level=1,
    business_key="ChargeCodeKey",
    source_tables="dim_chargetype",
    grain="One row per charge type (global ChargeCodeId) plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
SELECT
    c.ChargeCodeId AS ChargeCodeKey,
    c.ChargeCode,
    c.ChargeCodeName,
    c.ChargeCodeType,
    c.ChartId,
    c._portfolio AS PortfolioCode
FROM LH_Silver.dbo.dim_chargetype c
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS ChargeCodeKey,
    'UNKNOWN' AS ChargeCode,
    'Unknown' AS ChargeCodeName,
    'Unknown' AS ChargeCodeType,
    CAST(NULL AS BIGINT) AS ChartId,
    'UNKNOWN' AS PortfolioCode""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimLease
# One row per lease, together with its tenant's details, plus an Unknown row.
# 
# **Built from:** `dim_lease`, `dim_tenant`
# 
# **Key:** `LeaseKey`


# CELL ********************

seed_gold_table(
    target_table="DimLease",
    object_type="DIM",
    build_level=1,
    business_key="LeaseKey",
    source_tables="property_scope,dim_lease,dim_tenant",
    grain="One row per lease (global LeaseId) combined with Tenant attributes plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
SELECT
    l.LeaseId AS LeaseKey,
    l.TenantId,
    l.TenantCode,
    l.UnitCode,
    l.LeaseStatus,
    l.LeaseType,
    l.LeaseStartDate,
    l.LeaseEndDate,
    TRY_CAST(l.LeaseTermLengthInDays AS INT) AS LeaseTermLengthInDays,
    TRY_CAST(l.LeaseTermLengthInMonths AS DECIMAL(10,2)) AS LeaseTermLengthInMonths,
    (LOWER(COALESCE(l.LeaseTerminatedEarly, 'false')) = 'true') AS LeaseTerminatedEarly,
    l.EarlyTerminationDate,
    t.TenantStatus,
    t.MoveInDate,
    t.MoveOutDate,
    t.NoticeDate,
    t.Rent AS TenantRent,
    t.LeasingAgent,
    t.ShowAgent,
    l._portfolio AS PortfolioCode
FROM LH_Silver.dbo.dim_lease l
LEFT JOIN LH_Silver.dbo.dim_tenant t
    ON t.TenantId = l.TenantId
LEFT JOIN property_scope ps
    ON ps.PropertyId = t.PropertyId
-- BR-14 leases of excluded properties are left out
WHERE NOT COALESCE(ps.is_excluded, false)
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS LeaseKey,
    CAST(NULL AS BIGINT) AS TenantId,
    'UNKNOWN' AS TenantCode,
    CAST(NULL AS STRING) AS UnitCode,
    'Unknown' AS LeaseStatus,
    CAST(NULL AS STRING) AS LeaseType,
    CAST(NULL AS DATE) AS LeaseStartDate,
    CAST(NULL AS DATE) AS LeaseEndDate,
    CAST(NULL AS INT) AS LeaseTermLengthInDays,
    CAST(NULL AS DECIMAL(10,2)) AS LeaseTermLengthInMonths,
    false AS LeaseTerminatedEarly,
    CAST(NULL AS DATE) AS EarlyTerminationDate,
    CAST(NULL AS STRING) AS TenantStatus,
    CAST(NULL AS DATE) AS MoveInDate,
    CAST(NULL AS DATE) AS MoveOutDate,
    CAST(NULL AS DATE) AS NoticeDate,
    CAST(NULL AS DECIMAL(19,4)) AS TenantRent,
    CAST(NULL AS STRING) AS LeasingAgent,
    CAST(NULL AS STRING) AS ShowAgent,
    'UNKNOWN' AS PortfolioCode""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimMonth
# One row per calendar month, from the first to the last month found in the four Silver fact tables, with year, month and quarter columns, plus an Unknown row.
# 
# **Built from:** `fact_financialmeasures`, `fact_unitmeasures`, `fact_leasemeasures`, `fact_tenantaging`
# 
# **Key:** `MonthKey` (yyyymm)


# CELL ********************

seed_gold_table(
    target_table="DimMonth",
    object_type="DIM",
    build_level=1,
    business_key="MonthKey",
    source_tables="fact_financialmeasures,fact_unitmeasures,fact_leasemeasures,fact_tenantaging",
    grain="One row per calendar month covering Silver fact range plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
WITH bounds AS (
    SELECT
        MIN(Month) AS min_m,
        MAX(Month) AS max_m
    FROM (
        SELECT MIN(Month) AS Month FROM LH_Silver.dbo.fact_financialmeasures
        UNION ALL SELECT MAX(Month) FROM LH_Silver.dbo.fact_financialmeasures
        UNION ALL SELECT MIN(Month) FROM LH_Silver.dbo.fact_unitmeasures
        UNION ALL SELECT MAX(Month) FROM LH_Silver.dbo.fact_unitmeasures
        UNION ALL SELECT MIN(Month) FROM LH_Silver.dbo.fact_leasemeasures
        UNION ALL SELECT MAX(Month) FROM LH_Silver.dbo.fact_leasemeasures
        UNION ALL SELECT MIN(Month) FROM LH_Silver.dbo.fact_tenantaging
        UNION ALL SELECT MAX(Month) FROM LH_Silver.dbo.fact_tenantaging
    ) x
    WHERE Month IS NOT NULL
),
months AS (
    SELECT EXPLODE(SEQUENCE(
        TRUNC(COALESCE(min_m, DATE '2023-01-01'), 'MM'),
        TRUNC(COALESCE(max_m, DATE '2028-12-01'), 'MM'),
        INTERVAL 1 MONTH
    )) AS m
    FROM bounds
)
SELECT
    CAST(DATE_FORMAT(m, 'yyyyMM') AS INT) AS MonthKey,
    m AS MonthDate,
    YEAR(m) AS YearNum,
    MONTH(m) AS MonthNum,
    QUARTER(m) AS QuarterNum,
    DATE_FORMAT(m, 'yyyy-MM') AS YearMonth,
    DATE_FORMAT(m, 'MMM yyyy') AS MonthLabel,
    DAY(LAST_DAY(m)) AS DaysInMonth
FROM months
UNION ALL
SELECT
    CAST(-1 AS INT) AS MonthKey,
    CAST(NULL AS DATE) AS MonthDate,
    CAST(NULL AS INT) AS YearNum,
    CAST(NULL AS INT) AS MonthNum,
    CAST(NULL AS INT) AS QuarterNum,
    'UNKNOWN' AS YearMonth,
    'Unknown' AS MonthLabel,
    CAST(NULL AS INT) AS DaysInMonth""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimPortfolio
# One row per portfolio (A, B, C), with its name from `config.portfolio`. The key is the database number (8, 15, 6), plus an Unknown row.
# 
# **Built from:** `dim_database`, `cfg_portfolio`
# 
# **Key:** `PortfolioKey`


# CELL ********************

seed_gold_table(
    target_table="DimPortfolio",
    object_type="DIM",
    build_level=1,
    business_key="PortfolioKey",
    source_tables="dim_database",
    grain="One row per portfolio database plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
SELECT
    CAST(COALESCE(c.database_id, CAST(ABS(d.DatabaseId) / 100000000000 AS BIGINT)) AS BIGINT) AS PortfolioKey,
    d.DatabaseId AS SilverDatabaseId,
    d._portfolio AS PortfolioCode,
    COALESCE(c.portfolio_name, d._portfolio) AS PortfolioName,
    d.PIN,
    d.Source
FROM LH_Silver.dbo.dim_database d
LEFT JOIN cfg_portfolio c
    ON c.portfolio_id = d._portfolio
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS PortfolioKey,
    CAST(NULL AS BIGINT) AS SilverDatabaseId,
    'UNKNOWN' AS PortfolioCode,
    'Unknown' AS PortfolioName,
    CAST(NULL AS STRING) AS PIN,
    CAST(NULL AS STRING) AS Source""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimProperty
# One row per property, together with its property-list details, plus an Unknown row.
# 
# **Built from:** `dim_property`, `dim_propertylist`
# 
# **Key:** `PropertyKey`


# CELL ********************

seed_gold_table(
    target_table="DimProperty",
    object_type="DIM",
    build_level=1,
    business_key="PropertyKey",
    source_tables="property_scope,dim_property,dim_propertylist",
    grain="One row per property (global PropertyId) plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
WITH pl AS (
    SELECT
        PropertyId,
        MAX(CASE WHEN LOWER(PropertyListCode) = 'kw_all' THEN 1 ELSE 0 END) = 1 AS IsInKwAll,
        MAX(CASE WHEN LOWER(PropertyListCode) LIKE 'reg_%' THEN PropertyListCode END) AS RegionListCode,
        CONCAT_WS(',', SORT_ARRAY(COLLECT_SET(PropertyListCode))) AS PropertyLists
    FROM LH_Silver.dbo.dim_propertylist
    GROUP BY PropertyId
)
SELECT
    p.PropertyId AS PropertyKey,
    p.PropertyCode,
    p.PropertyName,
    p.IsActive,
    p.IsResidential,
    p.IsCommercial,
    p.IsAffordable,
    p.IsSenior,
    p.IsStudent,
    p.IsMilitary,
    p.IsPublicHousing,
    p.IsCondo,
    p.IsCoOp,
    p.IsAssociation,
    p.IsCSH,
    p.IsInternational,
    p.PostalAddress,
    p.PostalCity,
    p.PostalState,
    p.PostalZipCode,
    p.PostalCountry,
    p.PropertyLastClosedPeriod,
    p._portfolio AS PortfolioCode,
    COALESCE(pl.IsInKwAll, false) AS IsInKwAll,
    pl.RegionListCode,
    pl.PropertyLists
FROM LH_Silver.dbo.dim_property p
LEFT JOIN pl
    ON pl.PropertyId = p.PropertyId
LEFT JOIN property_scope ps
    ON ps.PropertyId = p.PropertyId
-- BR-14 excluded properties are left out; BR-20 a moved property keeps one row, the new manager's
WHERE NOT COALESCE(ps.is_excluded, false)
  AND ps.PropertyKey = p.PropertyId
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS PropertyKey,
    'UNKNOWN' AS PropertyCode,
    'Unknown' AS PropertyName,
    false AS IsActive,
    false AS IsResidential,
    false AS IsCommercial,
    false AS IsAffordable,
    false AS IsSenior,
    false AS IsStudent,
    false AS IsMilitary,
    false AS IsPublicHousing,
    false AS IsCondo,
    false AS IsCoOp,
    false AS IsAssociation,
    false AS IsCSH,
    false AS IsInternational,
    CAST(NULL AS STRING) AS PostalAddress,
    CAST(NULL AS STRING) AS PostalCity,
    CAST(NULL AS STRING) AS PostalState,
    CAST(NULL AS STRING) AS PostalZipCode,
    CAST(NULL AS STRING) AS PostalCountry,
    CAST(NULL AS DATE) AS PropertyLastClosedPeriod,
    'UNKNOWN' AS PortfolioCode,
    false AS IsInKwAll,
    CAST(NULL AS STRING) AS RegionListCode,
    CAST(NULL AS STRING) AS PropertyLists""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## DimUnit
# One row per unit, together with its unit-type details, plus an Unknown row.
# 
# **Built from:** `dim_unit`, `dim_unittype`
# 
# **Key:** `UnitKey`


# CELL ********************

seed_gold_table(
    target_table="DimUnit",
    object_type="DIM",
    build_level=1,
    business_key="UnitKey",
    source_tables="property_scope,dim_unit,dim_unittype",
    grain="One row per unit (global UnitId) combined with UnitType attributes plus Unknown (-1)",
    load_enabled=True,
    builder_sql="""\
SELECT
    u.UnitId AS UnitKey,
    u.UnitCode,
    ut.UnitTypeCode,
    ut.Description AS UnitTypeDescription,
    TRY_CAST(u.Beds AS INT) AS Beds,
    TRY_CAST(ut.Baths AS DECIMAL(5,2)) AS Baths,
    TRY_CAST(u.TotalRooms AS INT) AS TotalRooms,
    TRY_CAST(u.SquareFeet AS INT) AS SquareFeet,
    TRY_CAST(ut.SquareFeet AS INT) AS UnitTypeSquareFeet,
    u.SquareFeetRange,
    TRY_CAST(u.SquareFeetRangeSort AS INT) AS SquareFeetRangeSort,
    u.UnitMarketRent,
    u.MarketRentRange,
    TRY_CAST(u.MarketRentRangeSort AS INT) AS MarketRentRangeSort,
    u.RentalType,
    u.IsResidential,
    u.Status AS UnitStatus,
    u._portfolio AS PortfolioCode
FROM LH_Silver.dbo.dim_unit u
LEFT JOIN LH_Silver.dbo.dim_unittype ut
    ON ut.UnitTypeId = u.UnitTypeId
LEFT JOIN property_scope ps
    ON ps.PropertyId = u.PropertyId
-- BR-14 units of excluded properties are left out
WHERE NOT COALESCE(ps.is_excluded, false)
UNION ALL
SELECT
    CAST(-1 AS BIGINT) AS UnitKey,
    'UNKNOWN' AS UnitCode,
    'UNKNOWN' AS UnitTypeCode,
    'Unknown' AS UnitTypeDescription,
    CAST(NULL AS INT) AS Beds,
    CAST(NULL AS DECIMAL(5,2)) AS Baths,
    CAST(NULL AS INT) AS TotalRooms,
    CAST(NULL AS INT) AS SquareFeet,
    CAST(NULL AS INT) AS UnitTypeSquareFeet,
    CAST(NULL AS STRING) AS SquareFeetRange,
    CAST(NULL AS INT) AS SquareFeetRangeSort,
    CAST(NULL AS DECIMAL(19,4)) AS UnitMarketRent,
    CAST(NULL AS STRING) AS MarketRentRange,
    CAST(NULL AS INT) AS MarketRentRangeSort,
    CAST(NULL AS STRING) AS RentalType,
    false AS IsResidential,
    'Unknown' AS UnitStatus,
    'UNKNOWN' AS PortfolioCode""")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
