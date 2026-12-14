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

# # NB_DQ_Seed
# Saves the data-quality rules into `WH_Config.config.dq_rule`. `NB_DQ_Checks` reads that table and runs the rules, so this notebook is the source of truth for the rules (it is kept in Git).
# 
# **How to use**
# 1. Run the first code cell (`%run NB_Gold_Seed_Common`) and the helpers cell.
# 2. Run the cell of one rule to save only that rule, or run all cells to save every rule.
# 3. To try a rule first, add `preview=True` to the call: it runs the SQL and shows the result (one row per portfolio) and saves nothing.
# 
# **What a rule is:** an id, a name, a layer (`SILVER` or `GOLD`), a severity (`error` stops the run, `warning` is only reported) and a Spark SQL query that returns one row per portfolio: `portfolio`, `failed_rows`, `checked_rows` and an optional `detail`. `max_failed_pct` lets a rule tolerate a small share of failed rows (0 = none).
# 
# **To add a rule:** copy a rule's cell, change it and run it. No pipeline change is needed.
# 
# | Rule | Layer | Severity | Checks |
# |---|---|---|---|
# | SV-01 | Silver | error | keys are unique in every Silver table |
# | SV-02 | Silver | error | `kw_is` tree: more than 1% of nodes without a parent (BR-21, DP-08) |
# | SV-03 | Silver | warning | every enabled portfolio has rows in the four Silver fact tables |
# | SV-04 | Silver | warning | every enabled portfolio loaded successfully in the last 7 days |
# | GD-01 | Gold | error | keys are unique in every Gold dimension, and the grain is unique in every fact |
# | GD-02 | Gold | error | `FactFinancial` has no cash-book rows and only Actual or Budget (BR-03, BR-04) |
# | GD-03 | Gold | error | Gold matches Silver: arrears rows, lease-activity rows, occupancy days |
# | GD-04 | Gold | warning | fact rows that point at the Unknown key (-1) |
# | GD-05 | Gold | warning | unmapped accounts in `FactFinancial` (counted, never hidden) |
# | GD-06 | Gold | warning | trade-outs outside the plausible band |
# | GD-07 | Gold | warning | every enabled portfolio has rows in the four Gold fact tables |

# MARKDOWN ********************

# ## Setup
# Loads `endpoint()`, `register_views()` and the database name from `NB_Gold_Seed_Common`.

# CELL ********************

%run NB_Gold_Seed_Common

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Helpers
# `seed_dq_rule` saves one rule. The other helpers build the SQL that is the same for many tables.

# CELL ********************

def seed_dq_rule(rule_id, check_name, layer, entity, severity, rule_sql, description, max_failed_pct=0,
                 is_active=True, preview=False):
    if preview:
        register_views()
        spark.read.synapsesql(f"{DB}.log.etl_log") \
            .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(status AS STRING) AS status",
                        "CAST(log_ts AS TIMESTAMP) AS log_ts") \
            .createOrReplaceTempView("cfg_load_log")
        display(spark.sql(rule_sql))
        return
    jvm = spark._sc._gateway.jvm
    props = jvm.java.util.Properties()
    props.setProperty("accessToken", notebookutils.credentials.getToken("https://database.windows.net/"))
    con = jvm.java.sql.DriverManager.getConnection(f"jdbc:sqlserver://{endpoint()}:1433;database={DB};encrypt=true", props)
    try:
        st = con.prepareCall("{call config.usp_dq_rule_upsert(?, ?, ?, ?, ?, ?, ?, ?, ?)}")
        values = [rule_id, check_name, layer, entity, severity, max_failed_pct, rule_sql, is_active, description]
        for i, v in enumerate(values, 1):
            if isinstance(v, bool):
                st.setBoolean(i, v)
            elif isinstance(v, int):
                st.setInt(i, v)
            elif isinstance(v, float):
                st.setDouble(i, v)
            else:
                st.setString(i, v)
        st.execute()
    finally:
        con.close()
    print(f"saved {rule_id} {check_name} ({layer}, {severity})")


# Several rules check the same thing on many tables. These helpers write that SQL once.
# Every part returns: table_name, portfolio, failed_rows, checked_rows. The outer query adds up per portfolio
# and lists the tables that have failed rows in `detail`.
def per_portfolio_sql(parts):
    return ("SELECT portfolio, SUM(failed_rows) AS failed_rows, SUM(checked_rows) AS checked_rows,\n"
            "       NULLIF(concat_ws(', ', collect_list(CASE WHEN failed_rows > 0 THEN table_name END)), '') AS detail\n"
            "FROM (\n" + "\nUNION ALL\n".join(parts) + "\n) AS parts\nGROUP BY portfolio")


def unique_keys_sql(tables):
    """tables: (table, key columns, portfolio column or None). Failed rows = rows minus distinct keys."""
    parts = []
    for table, keys, portfolio in tables:
        name = table.split(".")[-1]
        if portfolio:
            parts.append(f"SELECT '{name}' AS table_name, portfolio, SUM(c - 1) AS failed_rows, SUM(c) AS checked_rows\n"
                         f"FROM (SELECT {portfolio} AS portfolio, COUNT(*) AS c FROM {table} GROUP BY {portfolio}, {keys}) AS x\n"
                         f"GROUP BY portfolio")
        else:
            parts.append(f"SELECT '{name}' AS table_name, CAST(NULL AS STRING) AS portfolio, SUM(c - 1) AS failed_rows, SUM(c) AS checked_rows\n"
                         f"FROM (SELECT COUNT(*) AS c FROM {table} GROUP BY {keys}) AS x")
    return per_portfolio_sql(parts)


def has_rows_sql(tables, table_column, config_column):
    """Every enabled portfolio must have rows in each table. Failed rows = tables without rows for the portfolio."""
    counts = "\nUNION ALL\n".join(
        f"SELECT '{t.split('.')[-1]}' AS table_name, {table_column} AS pid, COUNT(*) AS n FROM {t} GROUP BY {table_column}" for t in tables)
    names = ", ".join(f"('{t.split('.')[-1]}')" for t in tables)
    return f"""WITH counts AS (
{counts}
)
SELECT c.portfolio_id AS portfolio,
       SUM(CASE WHEN COALESCE(x.n, 0) = 0 THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows,
       NULLIF(concat_ws(', ', collect_list(CASE WHEN COALESCE(x.n, 0) = 0 THEN t.table_name END)), '') AS detail
FROM cfg_portfolio AS c
CROSS JOIN (VALUES {names}) AS t(table_name)
LEFT JOIN counts AS x ON x.table_name = t.table_name AND x.pid = c.{config_column}
GROUP BY c.portfolio_id"""


def unknown_keys_sql(tables):
    """tables: (table, key columns). Failed rows = rows where any key is -1 (the Unknown member)."""
    parts = []
    for table, keys in tables:
        condition = " OR ".join(f"{k.strip()} = -1" for k in keys.split(","))
        parts.append(f"SELECT '{table.split('.')[-1]}' AS table_name, _portfolio AS portfolio, "
                     f"SUM(CASE WHEN {condition} THEN 1 ELSE 0 END) AS failed_rows, COUNT(*) AS checked_rows\n"
                     f"FROM {table} GROUP BY _portfolio")
    return per_portfolio_sql(parts)


SILVER_FACTS = ['LH_Silver.dbo.fact_financialmeasures', 'LH_Silver.dbo.fact_leasemeasures', 'LH_Silver.dbo.fact_tenantaging', 'LH_Silver.dbo.fact_unitmeasures']
GOLD_FACTS = ['LH_Gold.dbo.factfinancial', 'LH_Gold.dbo.factarrears', 'LH_Gold.dbo.factleaseactivity', 'LH_Gold.dbo.factunitoccupancy']

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-01 Silver keys are unique
# Every Silver table has one row per key (a duplicate key means exact or conflicting duplicates got through, BR-15). Failed rows = rows minus distinct keys. `detail` lists the tables with duplicates.

# CELL ********************

seed_dq_rule(
    rule_id="SV-01",
    check_name="silver_keys_unique",
    layer="SILVER",
    entity="all Silver tables",
    severity="error",
    description="Every Silver table has one row per key; facts per key, amount type or event, and portfolio (BR-01, BR-15)",
    rule_sql=unique_keys_sql([
        ("LH_Silver.dbo.dim_account", "AccountId", "_portfolio"),
        ("LH_Silver.dbo.dim_accounttree", "AccountTreeDetailId", "_portfolio"),
        ("LH_Silver.dbo.dim_accounttreeaccount", "AccountTreeDetailId, AccountId", "_portfolio"),
        ("LH_Silver.dbo.dim_book", "BookId", "_portfolio"),
        ("LH_Silver.dbo.dim_chargetype", "ChargeCodeId", "_portfolio"),
        ("LH_Silver.dbo.dim_database", "DatabaseId", "_portfolio"),
        ("LH_Silver.dbo.dim_lease", "LeaseId", "_portfolio"),
        ("LH_Silver.dbo.dim_property", "PropertyId", "_portfolio"),
        ("LH_Silver.dbo.dim_propertylist", "PropertyListCode, PropertyId", "_portfolio"),
        ("LH_Silver.dbo.dim_tenant", "TenantId", "_portfolio"),
        ("LH_Silver.dbo.dim_unit", "UnitId", "_portfolio"),
        ("LH_Silver.dbo.dim_unittype", "UnitTypeId", "_portfolio"),
        ("LH_Silver.dbo.fact_financialmeasures", "PropertyId, AccountId, BookId, Month, AmountType", "_portfolio"),
        ("LH_Silver.dbo.fact_leasemeasures", "LeaseId, Month, LeaseEvent", "_portfolio"),
        ("LH_Silver.dbo.fact_tenantaging", "TenantId, ChargeCodeId, Month", "_portfolio"),
        ("LH_Silver.dbo.fact_unitmeasures", "UnitId, Month, Type, Subtype", "_portfolio"),
    ]),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-02 Reporting tree has its parents (BR-21)
# In the `kw_is` income-statement tree every node except the root points to a parent node (`TotalInto`) of the same portfolio. More than 1% of nodes without a parent means the tree response cannot be trusted (BR-21, DP-08). Failed rows = nodes with a missing parent.

# CELL ********************

seed_dq_rule(
    rule_id="SV-02",
    check_name="kw_is_tree_parents",
    layer="SILVER",
    entity="dim_accounttree",
    severity="error",
    max_failed_pct=1,
    description="kw_is tree: more than 1% of nodes with a missing parent means the tree is not trusted (BR-21, DP-08)",
    rule_sql="""\
SELECT n._portfolio AS portfolio,
       SUM(CASE WHEN n.TotalInto IS NOT NULL AND p.AccountTreeDetailId IS NULL THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows
FROM LH_Silver.dbo.dim_accounttree AS n
LEFT JOIN LH_Silver.dbo.dim_accounttree AS p
    ON p.AccountTreeDetailId = n.TotalInto
    AND p._portfolio = n._portfolio
    AND LOWER(p.AccountTreeCode) = 'kw_is'
WHERE LOWER(n.AccountTreeCode) = 'kw_is'
GROUP BY n._portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-03 Every portfolio has Silver data
# Each enabled portfolio must have rows in the four Silver fact tables. Failed rows = fact tables without rows for the portfolio; `detail` names them.

# CELL ********************

seed_dq_rule(
    rule_id="SV-03",
    check_name="portfolio_has_silver_data",
    layer="SILVER",
    entity="Silver fact tables",
    severity="warning",
    description="Every enabled portfolio has rows in the four Silver fact tables",
    rule_sql=has_rows_sql(SILVER_FACTS, "_portfolio", "portfolio_id"),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-04 Every portfolio loaded recently
# Each enabled portfolio needs a successful load in the load log in the last 7 days (freshness, DP-10). `detail` always shows the time of the last successful load, which R-8 can show.

# CELL ********************

seed_dq_rule(
    rule_id="SV-04",
    check_name="portfolio_loaded_recently",
    layer="SILVER",
    entity="log.etl_log",
    severity="warning",
    description="Every enabled portfolio has a successful load in the last 7 days (DP-10)",
    rule_sql="""\
SELECT c.portfolio_id AS portfolio,
       CASE WHEN MAX(CASE WHEN l.status = 'Succeeded' THEN l.log_ts END) >= current_timestamp() - INTERVAL 7 DAYS THEN 0 ELSE 1 END AS failed_rows,
       1 AS checked_rows,
       concat('last successful load: ', COALESCE(CAST(MAX(CASE WHEN l.status = 'Succeeded' THEN l.log_ts END) AS STRING), 'never')) AS detail
FROM cfg_portfolio AS c
LEFT JOIN cfg_load_log AS l ON l.portfolio_id = c.portfolio_id
GROUP BY c.portfolio_id""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-01 Gold keys and grain are unique
# Every Gold dimension has one row per key, and every fact has one row per grain (the business key in `config.gold_control`). Failed rows = rows minus distinct keys; `detail` lists the tables with duplicates.

# CELL ********************

seed_dq_rule(
    rule_id="GD-01",
    check_name="gold_keys_unique",
    layer="GOLD",
    entity="all Gold tables",
    severity="error",
    description="Every Gold dimension has one row per key and every fact one row per grain",
    rule_sql=unique_keys_sql([
        ("LH_Gold.dbo.dimaccount", "AccountKey", None),
        ("LH_Gold.dbo.dimbook", "BookKey", None),
        ("LH_Gold.dbo.dimchargecode", "ChargeCodeKey", None),
        ("LH_Gold.dbo.dimlease", "LeaseKey", None),
        ("LH_Gold.dbo.dimmonth", "MonthKey", None),
        ("LH_Gold.dbo.dimportfolio", "PortfolioKey", None),
        ("LH_Gold.dbo.dimproperty", "PropertyKey", None),
        ("LH_Gold.dbo.dimunit", "UnitKey", None),
        ("LH_Gold.dbo.factfinancial", "PortfolioKey, PropertyKey, AccountKey, BookKey, MonthKey, AmountType", "_portfolio"),
        ("LH_Gold.dbo.factarrears", "PortfolioKey, PropertyKey, LeaseKey, TenantId, ChargeCodeKey, MonthKey", "_portfolio"),
        ("LH_Gold.dbo.factleaseactivity", "PortfolioKey, PropertyKey, UnitKey, LeaseKey, MonthKey, LeaseEvent", "_portfolio"),
        ("LH_Gold.dbo.factunitoccupancy", "PortfolioKey, PropertyKey, UnitKey, MonthKey", "_portfolio"),
    ]),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-02 No cash books in FactFinancial
# `FactFinancial` only holds reporting books (never cash books, BR-03) and the amount types Actual and Budget (BR-04). Failed rows = rows that break this.

# CELL ********************

seed_dq_rule(
    rule_id="GD-02",
    check_name="gold_no_cash_books",
    layer="GOLD",
    entity="factfinancial",
    severity="error",
    description="FactFinancial has no cash-book rows and only the amount types Actual and Budget (BR-03, BR-04)",
    rule_sql="""\
SELECT f._portfolio AS portfolio,
       SUM(CASE WHEN COALESCE(b.IsCashBook, false) OR f.AmountType NOT IN ('Actual', 'Budget') THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows
FROM LH_Gold.dbo.factfinancial AS f
LEFT JOIN LH_Gold.dbo.dimbook AS b ON b.BookKey = f.BookKey
GROUP BY f._portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-03 Gold matches Silver
# Three facts must reproduce their Silver source: arrears rows, lease-activity rows and the total of the occupancy status days. Failed rows = the difference per portfolio; `detail` names the table.

# CELL ********************

seed_dq_rule(
    rule_id="GD-03",
    check_name="gold_matches_silver",
    layer="GOLD",
    entity="factarrears, factleaseactivity, factunitoccupancy",
    severity="error",
    description="Gold reproduces its Silver source: arrears rows, lease-activity rows, occupancy status days",
    rule_sql=per_portfolio_sql([
        """SELECT 'factarrears' AS table_name, s.portfolio, ABS(s.n - COALESCE(g.n, 0)) AS failed_rows, s.n AS checked_rows
FROM (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM LH_Silver.dbo.fact_tenantaging GROUP BY _portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM LH_Gold.dbo.factarrears GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
        """SELECT 'factleaseactivity' AS table_name, s.portfolio, ABS(s.n - COALESCE(g.n, 0)) AS failed_rows, s.n AS checked_rows
FROM (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM LH_Silver.dbo.fact_leasemeasures GROUP BY _portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM LH_Gold.dbo.factleaseactivity GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
        """SELECT 'factunitoccupancy' AS table_name, s.portfolio, CAST(ROUND(ABS(s.days - COALESCE(g.days, 0)), 0) AS BIGINT) AS failed_rows, CAST(s.days AS BIGINT) AS checked_rows
FROM (SELECT _portfolio AS portfolio, SUM(COALESCE(TRY_CAST(Days AS DECIMAL(18, 2)), 0)) AS days FROM LH_Silver.dbo.fact_unitmeasures WHERE Type = 'Status' GROUP BY _portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, SUM(TotalDays) AS days FROM LH_Gold.dbo.factunitoccupancy GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
    ]),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-04 Facts that point at the Unknown key
# A fact row whose key is -1 has no matching dimension row (a missing property, lease, unit and so on). It is kept, never dropped, but counted. Failed rows = fact rows with at least one -1 key; `detail` lists the facts.

# CELL ********************

seed_dq_rule(
    rule_id="GD-04",
    check_name="gold_unknown_keys",
    layer="GOLD",
    entity="all Gold facts",
    severity="warning",
    description="Fact rows with a key that points at the Unknown member (-1)",
    rule_sql=unknown_keys_sql([
        ("LH_Gold.dbo.factfinancial", "PortfolioKey, PropertyKey, AccountKey, BookKey, MonthKey"),
        ("LH_Gold.dbo.factarrears", "PortfolioKey, PropertyKey, LeaseKey, ChargeCodeKey, MonthKey"),
        ("LH_Gold.dbo.factleaseactivity", "PortfolioKey, PropertyKey, UnitKey, LeaseKey, MonthKey"),
        ("LH_Gold.dbo.factunitoccupancy", "PortfolioKey, PropertyKey, UnitKey, MonthKey"),
    ]),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-05 Unmapped accounts
# Amounts of accounts that are not in the `kw_is` tree are shown as "Unmapped accounts" and counted here, never hidden (brief, `IsUnmapped`). Failed rows = unmapped `FactFinancial` rows; `detail` gives the number of accounts.

# CELL ********************

seed_dq_rule(
    rule_id="GD-05",
    check_name="gold_unmapped_accounts",
    layer="GOLD",
    entity="factfinancial",
    severity="warning",
    description="FactFinancial rows of accounts that are not in the kw_is tree (shown as Unmapped accounts)",
    rule_sql="""\
SELECT _portfolio AS portfolio,
       SUM(CASE WHEN IsUnmapped THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows,
       concat(COUNT(DISTINCT CASE WHEN IsUnmapped THEN AccountKey END), ' unmapped accounts') AS detail
FROM LH_Gold.dbo.factfinancial
GROUP BY _portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-06 Trade-outs outside the plausible band
# A trade-out is the rent change between the old and the new lease. Eligible rows (New or Renewal with both rents) outside -30% to +30% are reported as warnings. Failed rows = eligible rows outside the band.

# CELL ********************

seed_dq_rule(
    rule_id="GD-06",
    check_name="gold_trade_out_outside_band",
    layer="GOLD",
    entity="factleaseactivity",
    severity="warning",
    description="Eligible trade-outs outside the plausible band of -30% to +30%",
    rule_sql="""\
SELECT _portfolio AS portfolio,
       SUM(CASE WHEN NOT IsInTradeOutBand THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows
FROM LH_Gold.dbo.factleaseactivity
WHERE IsTradeOutEligible
GROUP BY _portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-07 Every portfolio has Gold data
# Each enabled portfolio must have rows in the four Gold fact tables. Failed rows = fact tables without rows for the portfolio; `detail` names them.

# CELL ********************

seed_dq_rule(
    rule_id="GD-07",
    check_name="portfolio_has_gold_data",
    layer="GOLD",
    entity="Gold fact tables",
    severity="warning",
    description="Every enabled portfolio has rows in the four Gold fact tables",
    rule_sql=has_rows_sql(GOLD_FACTS, "PortfolioKey", "database_id"),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
