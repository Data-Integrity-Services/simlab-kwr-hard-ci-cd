# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "6c6a2a86-c72b-47b4-bca7-19898fa9c7e9",
# META       "default_lakehouse_name": "LH_Gold",
# META       "default_lakehouse_workspace_id": "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60",
# META       "known_lakehouses": [
# META         {
# META           "id": "6c6a2a86-c72b-47b4-bca7-19898fa9c7e9"
# META         },
# META         {
# META           "id": "e2a6a0f4-c03c-4889-b95f-b13763b38ec4"
# META         }
# META       ]
# META     }
# META   }
# META }

# MARKDOWN ********************

# # NB_DQ_Seed
# Saves the data-quality rules into `WH_Config.config.dq_rule`. `NB_Gold_Table` (step check) reads that table and runs the rules in every Gold load, so this notebook is the source of truth for the rules (it is kept in Git).
# 
# **How to use**
# 1. Run the first code cell (`%run NB_Gold_Seed_Common`) and the helpers cell.
# 2. Run the cell of one rule to save only that rule, or run all cells to save every rule.
# 3. To try a rule first, add `preview=True` to the call: it runs the SQL and shows the result (one row per portfolio) and saves nothing.
# 
# **What a rule is:** an id, a name, a layer (`SILVER` or `GOLD`), a severity (`error` stops the run, `warning` is only reported) and a Spark SQL query that returns one row per portfolio: `portfolio`, `failed_rows`, `checked_rows` and an optional `detail`. `max_failed_pct` lets a rule tolerate a small share of failed rows (0 = none).
# 
# **Gold rules read `gold_<table>`**, views over the staging tables in a Gold load, and over the published tables with `preview=True`.
# 
# **To add a rule:** copy a rule's cell, change it and run it. No pipeline change is needed.
# 
# | Rule | Layer | Severity | Checks |
# |---|---|---|---|
# | SV-01 | Silver | error | keys are unique in every Silver table |
# | SV-02 | Silver | error | `kw_is` tree: more than 1% of nodes without a parent (BR-21, DP-08) |
# | SV-03 | Silver | warning | every enabled portfolio has rows in the four Silver fact tables |
# | SV-04 | Silver | warning | every enabled portfolio loaded successfully in the last 7 days |
# | SV-05 | Silver | warning | the next load window is not ahead of the first open month (watermark, BR-11) |
# | SV-06 | Silver | warning | the latest load window was saved by a run that succeeded for the portfolio |
# | SV-07 | Silver | warning | no lease is longer than 120 months or negative (a typo in a lease date) |
# | GD-01 | Gold | error | keys are unique in every Gold dimension, and the grain is unique in every fact |
# | GD-02 | Gold | error | `FactFinancial` has no cash-book rows and only Actual or Budget (BR-03, BR-04) |
# | GD-03 | Gold | error | Gold matches Silver, with the exclusion list and manager months applied: arrears rows, lease-activity rows, occupancy days |
# | GD-04 | Gold | warning | fact rows that point at the Unknown key (-1) |
# | GD-05 | Gold | warning | unmapped accounts in `FactFinancial` (counted, never hidden) |
# | GD-06 | Gold | warning | trade-outs outside the plausible band |
# | GD-07 | Gold | warning | every enabled portfolio has rows in the four Gold fact tables |
# | GD-08 | Gold | error | no property of `config.property_exclusion` is in any Gold dimension or fact (BR-14, DR-10) |
# | GD-09 | Gold | error | a property of `config.property_manager` has one key and each company only its own months (BR-20, DR-09) |
# | GD-10 | Gold | error | one Budget row per portfolio, property, account and month in `FactFinancial`, so no second budget book is counted (IMP-29, #66) |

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

import re


def register_dq_views():
    """The views a rule may read, for preview=True: the config views, the published Gold as gold_<table>, and property_scope."""
    register_views()  # NB_Gold_Seed_Common: portfolios, books, exclusion list, manager changes, property_scope
    spark.read.synapsesql(f"{DB}.log.etl_log") \
        .selectExpr("CAST(run_id AS STRING) AS run_id", "CAST(portfolio_id AS STRING) AS portfolio_id",
                    "CAST(status AS STRING) AS status", "CAST(log_ts AS TIMESTAMP) AS log_ts") \
        .createOrReplaceTempView("cfg_load_log")
    spark.read.synapsesql(f"{DB}.config.load_window") \
        .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(next_start AS DATE) AS next_start",
                    "CAST(run_id AS STRING) AS run_id", "CAST(saved_ts AS TIMESTAMP) AS saved_ts") \
        .createOrReplaceTempView("cfg_load_window")
    for row in spark.read.synapsesql(f"{DB}.config.gold_control").where("CAST(load_enabled AS INT) = 1").collect():
        if row["object_type"].upper() != "VIEW":
            spark.read.table(f"LH_Gold.dbo.{row['target_table']}").createOrReplaceTempView(f"gold_{row['target_table'].lower()}")
    for t in ("fact_tenantaging", "fact_leasemeasures", "fact_unitmeasures"):
        spark.read.table(f"LH_Silver.dbo.{t}").createOrReplaceTempView(f"silver_{t}")


def seed_dq_rule(rule_id, check_name, layer, entity, severity, rule_sql, description, max_failed_pct=0,
                 is_active=True, preview=False):
    if preview:
        register_dq_views()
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


def short(table):
    """gold_factfinancial -> factfinancial: the name shown in `detail`."""
    return re.sub(r"^gold_", "", table.split(".")[-1])


def silver_in_scope(table):
    """Silver rows of the same scope as Gold: not excluded (BR-14) and inside the months of the property's manager (BR-20).
    The same filter as in the Gold builders, through the view property_scope."""
    return (f"FROM {table} AS f\nLEFT JOIN property_scope AS ps ON ps.PropertyId = f.PropertyId\n"
            "WHERE NOT COALESCE(ps.is_excluded, false)\n"
            "  AND (ps.valid_from IS NULL OR f.Month >= ps.valid_from)\n"
            "  AND (ps.valid_to IS NULL OR f.Month <= ps.valid_to)")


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
        name = short(table)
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
        f"SELECT '{short(t)}' AS table_name, {table_column} AS pid, COUNT(*) AS n FROM {t} GROUP BY {table_column}" for t in tables)
    names = ", ".join(f"('{short(t)}')" for t in tables)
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
        parts.append(f"SELECT '{short(table)}' AS table_name, _portfolio AS portfolio, "
                     f"SUM(CASE WHEN {condition} THEN 1 ELSE 0 END) AS failed_rows, COUNT(*) AS checked_rows\n"
                     f"FROM {table} GROUP BY _portfolio")
    return per_portfolio_sql(parts)


def excluded_rows_sql(tables):
    """tables: (name, FROM and JOIN SQL with the alias x, property id expression, portfolio expression).
    Failed rows = rows of a property on the exclusion list (BR-14)."""
    parts = [f"SELECT '{name}' AS table_name, {portfolio} AS portfolio, SUM(CASE WHEN ex.PropertyId IS NOT NULL THEN 1 ELSE 0 END) AS failed_rows, COUNT(*) AS checked_rows\n"
             f"FROM {source}\nLEFT JOIN ex ON ex.PropertyId = {prop}\nGROUP BY {portfolio}" for name, source, prop, portfolio in tables]
    return ("WITH ex AS (\n    SELECT CAST(property_id AS BIGINT) AS PropertyId FROM cfg_property_exclusion WHERE property_id IS NOT NULL\n    UNION\n"
            "    SELECT p.PropertyId\n    FROM cfg_property_exclusion AS e\n"
            "    JOIN LH_Silver.dbo.dim_property AS p ON p._portfolio = e.portfolio_id AND p.PropertyCode = e.property_code\n)\n"
            + per_portfolio_sql(parts))


def manager_change_sql(facts):
    """facts: Gold fact tables. Failed rows = rows of a moved property under an old key or outside the months of their company (BR-20)."""
    parts = [f"SELECT '{short(t)}' AS table_name, f._portfolio AS portfolio,\n"
             f"       SUM(CASE WHEN k.kw_property_code IS NULL THEN 0\n"
             f"                WHEN f.PropertyKey <> k.PropertyKey THEN 1\n"
             f"                WHEN m.property_id IS NULL THEN 1\n"
             f"                ELSE 0 END) AS failed_rows,\n"
             f"       COUNT(*) AS checked_rows\n"
             f"FROM {t} AS f\n"
             f"LEFT JOIN keys AS k ON k.property_id = f.PropertyKey\n"
             f"LEFT JOIN periods AS m ON m.kw_property_code = k.kw_property_code AND m.db = f.PortfolioKey\n"
             f"    AND f.MonthDate >= m.valid_from AND (m.valid_to IS NULL OR f.MonthDate <= m.valid_to)\n"
             f"GROUP BY f._portfolio" for t in facts]
    return ("WITH periods AS (\n"
            "    SELECT m.kw_property_code, CAST(m.property_id AS BIGINT) AS property_id, pc.database_id AS db,\n"
            "           CAST(m.valid_from_month AS DATE) AS valid_from, CAST(m.valid_to_month AS DATE) AS valid_to\n"
            "    FROM cfg_property_manager AS m\n"
            "    JOIN cfg_portfolio AS pc ON pc.portfolio_id = m.portfolio_id\n),\n"
            "current_manager AS (\n"
            "    SELECT kw_property_code, property_id AS PropertyKey\n"
            "    FROM (\n"
            "        SELECT kw_property_code, property_id,\n"
            "               ROW_NUMBER() OVER (PARTITION BY kw_property_code\n"
            "                                  ORDER BY COALESCE(valid_to, DATE '9999-12-31') DESC, valid_from DESC) AS rn\n"
            "        FROM periods\n"
            "    ) AS ranked\n"
            "    WHERE rn = 1\n),\n"
            "keys AS (\n"
            "    SELECT DISTINCT p.kw_property_code, p.property_id, c.PropertyKey\n"
            "    FROM periods AS p\n"
            "    JOIN current_manager AS c ON c.kw_property_code = p.kw_property_code\n)\n"
            + per_portfolio_sql(parts))


SILVER_FACTS = ['LH_Silver.dbo.fact_financialmeasures', 'LH_Silver.dbo.fact_leasemeasures', 'LH_Silver.dbo.fact_tenantaging', 'LH_Silver.dbo.fact_unitmeasures']
GOLD_FACTS = ['gold_factfinancial', 'gold_factarrears', 'gold_factleaseactivity', 'gold_factunitoccupancy']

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
       CASE WHEN MAX(CASE WHEN l.status IN ('Succeeded', 'Silver succeeded') THEN l.log_ts END) >= current_timestamp() - INTERVAL 7 DAYS THEN 0 ELSE 1 END AS failed_rows,
       1 AS checked_rows,
       concat('last successful load: ', COALESCE(CAST(MAX(CASE WHEN l.status IN ('Succeeded', 'Silver succeeded') THEN l.log_ts END) AS STRING), 'never')) AS detail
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

# ## SV-05 The next load window is not ahead of the first open month
# The load window saves where the next load starts. It must start no later than the month after the earliest closed period of the portfolio: then every open month is reloaded (BR-11, DP-02). A window ahead of it would leave open months stale. Failed rows = 1 for a portfolio whose window is ahead; `detail` shows both months. A warning, because the window is saved by the Bronze and Silver pipelines of other tracks.

# CELL ********************

seed_dq_rule(
    rule_id="SV-05",
    check_name="load_window_not_ahead",
    layer="SILVER",
    entity="config.load_window",
    severity="warning",
    description="The next load window starts no later than the month after the earliest closed period, so open months are reloaded (BR-11, DP-02)",
    rule_sql="""\
WITH latest AS (
    SELECT portfolio_id, next_start,
           ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY saved_ts DESC) AS rn
    FROM cfg_load_window
),
closed AS (
    SELECT _portfolio AS portfolio_id, add_months(trunc(MIN(PropertyLastClosedPeriod), 'MM'), 1) AS first_open_month
    FROM LH_Silver.dbo.dim_property
    GROUP BY _portfolio
)
SELECT c.portfolio_id AS portfolio,
       CASE WHEN l.next_start > k.first_open_month THEN 1 ELSE 0 END AS failed_rows,
       1 AS checked_rows,
       concat('next start ', CAST(l.next_start AS STRING), ', first open month ', CAST(k.first_open_month AS STRING)) AS detail
FROM cfg_portfolio AS c
JOIN latest AS l ON l.portfolio_id = c.portfolio_id AND l.rn = 1
JOIN closed AS k ON k.portfolio_id = c.portfolio_id""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-06 The load window was moved by a successful run
# The latest saved load window of a portfolio must come from a run that loaded it successfully: that run has a Succeeded row in the load log for the portfolio and no other status (for example 'Silver failed'). A window moved by a failed run would skip data. Failed rows = 1 for a portfolio whose window does not; `detail` names the run. A warning, because the window is saved by the Bronze and Silver pipelines of other tracks.

# CELL ********************

seed_dq_rule(
    rule_id="SV-06",
    check_name="load_window_after_success",
    layer="SILVER",
    entity="config.load_window, log.etl_log",
    severity="warning",
    description="The latest load window was saved by a run that succeeded for the portfolio (DP-02, DP-11)",
    rule_sql="""\
WITH latest AS (
    SELECT portfolio_id, run_id,
           ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY saved_ts DESC) AS rn
    FROM cfg_load_window
),
runs AS (
    SELECT run_id, portfolio_id,
           MAX(CASE WHEN status IN ('Succeeded', 'Silver succeeded') THEN 1 ELSE 0 END) AS succeeded,
           MAX(CASE WHEN status NOT IN ('Succeeded', 'Silver succeeded') THEN 1 ELSE 0 END) AS other
    FROM cfg_load_log
    GROUP BY run_id, portfolio_id
)
SELECT c.portfolio_id AS portfolio,
       CASE WHEN COALESCE(r.succeeded, 0) = 1 AND COALESCE(r.other, 0) = 0 THEN 0 ELSE 1 END AS failed_rows,
       1 AS checked_rows,
       concat('window saved by run ', substring(l.run_id, 1, 8)) AS detail
FROM cfg_portfolio AS c
JOIN latest AS l ON l.portfolio_id = c.portfolio_id AND l.rn = 1
LEFT JOIN runs AS r ON r.run_id = l.run_id AND r.portfolio_id = l.portfolio_id""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## SV-07 Lease terms are plausible
# A lease with a term over 120 months (10 years) or a negative term is most likely a typo in a lease date: all other leases are 60 months or less. It is kept in Silver and Gold and only reported (BR-07). Failed rows = leases outside 0 to 120 months; `detail` gives the longest term. Found by Felix on IMP-27: one lease of portfolio A ends in 2120 (1,126.97 months).

# CELL ********************

seed_dq_rule(
    rule_id="SV-07",
    check_name="lease_term_plausible",
    layer="SILVER",
    entity="LH_Silver.dbo.dim_lease",
    severity="warning",
    description="No lease has a term over 120 months or below 0 (a typo in a lease date, LeaseTermLengthInMonths)",
    rule_sql="""\
SELECT _portfolio AS portfolio,
       SUM(CASE WHEN TRY_CAST(LeaseTermLengthInMonths AS DECIMAL(19, 4)) NOT BETWEEN 0 AND 120 THEN 1 ELSE 0 END) AS failed_rows,
       COUNT(*) AS checked_rows,
       concat('longest term: ', COALESCE(CAST(MAX(TRY_CAST(LeaseTermLengthInMonths AS DECIMAL(19, 4))) AS STRING), 'none'), ' months') AS detail
FROM LH_Silver.dbo.dim_lease
GROUP BY _portfolio""",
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
        ("gold_dimaccount", "AccountKey", None),
        ("gold_dimbook", "BookKey", None),
        ("gold_dimchargecode", "ChargeCodeKey", None),
        ("gold_dimlease", "LeaseKey", None),
        ("gold_dimmonth", "MonthKey", None),
        ("gold_dimportfolio", "PortfolioKey", None),
        ("gold_dimproperty", "PropertyKey", None),
        ("gold_dimunit", "UnitKey", None),
        ("gold_factfinancial", "PortfolioKey, PropertyKey, AccountKey, BookKey, MonthKey, AmountType", "_portfolio"),
        ("gold_factarrears", "PortfolioKey, PropertyKey, LeaseKey, TenantId, ChargeCodeKey, MonthKey", "_portfolio"),
        ("gold_factleaseactivity", "PortfolioKey, PropertyKey, UnitKey, LeaseKey, MonthKey, LeaseEvent", "_portfolio"),
        ("gold_factunitoccupancy", "PortfolioKey, PropertyKey, UnitKey, MonthKey", "_portfolio"),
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
FROM gold_factfinancial AS f
LEFT JOIN gold_dimbook AS b ON b.BookKey = f.BookKey
GROUP BY f._portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-03 Gold matches Silver
# Three facts must reproduce their Silver source: arrears rows, lease-activity rows and the total of the occupancy status days. Failed rows = the difference per portfolio; `detail` names the table. The Silver side gets the same Gold rules as the builders (the exclusion list, BR-14, and the manager months, BR-20), so a configured exclusion is not a difference.

# CELL ********************

seed_dq_rule(
    rule_id="GD-03",
    check_name="gold_matches_silver",
    layer="GOLD",
    entity="factarrears, factleaseactivity, factunitoccupancy",
    severity="error",
    description="Gold reproduces its Silver source, with the exclusion list and manager months applied: arrears rows, lease-activity rows, occupancy status days",
    rule_sql=per_portfolio_sql([
        f"""SELECT 'factarrears' AS table_name, s.portfolio, ABS(s.n - COALESCE(g.n, 0)) AS failed_rows, s.n AS checked_rows
FROM (SELECT f._portfolio AS portfolio, COUNT(*) AS n
{silver_in_scope('silver_fact_tenantaging')}
GROUP BY f._portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM gold_factarrears GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
        f"""SELECT 'factleaseactivity' AS table_name, s.portfolio, ABS(s.n - COALESCE(g.n, 0)) AS failed_rows, s.n AS checked_rows
FROM (SELECT f._portfolio AS portfolio, COUNT(*) AS n
{silver_in_scope('silver_fact_leasemeasures')}
GROUP BY f._portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, COUNT(*) AS n FROM gold_factleaseactivity GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
        f"""SELECT 'factunitoccupancy' AS table_name, s.portfolio, CAST(ROUND(ABS(s.days - COALESCE(g.days, 0)), 0) AS BIGINT) AS failed_rows, CAST(s.days AS BIGINT) AS checked_rows
FROM (SELECT f._portfolio AS portfolio, SUM(COALESCE(TRY_CAST(f.Days AS DECIMAL(18, 2)), 0)) AS days
{silver_in_scope('silver_fact_unitmeasures')}
  AND f.Type = 'Status'
GROUP BY f._portfolio) AS s
LEFT JOIN (SELECT _portfolio AS portfolio, SUM(TotalDays) AS days FROM gold_factunitoccupancy GROUP BY _portfolio) AS g ON g.portfolio = s.portfolio""",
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
        ("gold_factfinancial", "PortfolioKey, PropertyKey, AccountKey, BookKey, MonthKey"),
        ("gold_factarrears", "PortfolioKey, PropertyKey, LeaseKey, ChargeCodeKey, MonthKey"),
        ("gold_factleaseactivity", "PortfolioKey, PropertyKey, UnitKey, LeaseKey, MonthKey"),
        ("gold_factunitoccupancy", "PortfolioKey, PropertyKey, UnitKey, MonthKey"),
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
FROM gold_factfinancial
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
FROM gold_factleaseactivity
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

# MARKDOWN ********************

# ## GD-08 The exclusion list reaches every Gold table
# A property on `config.property_exclusion` (matched by `property_id`, or by portfolio and `property_code`) must not be in any Gold dimension or fact (BR-14). Failed rows = rows of an excluded property. With an empty list the rule passes. Units and leases are matched through their Silver property.

# CELL ********************

seed_dq_rule(
    rule_id="GD-08",
    check_name="gold_exclusion_applied",
    layer="GOLD",
    entity="Gold dimensions and facts",
    severity="error",
    description="No property of the exclusion list is in any Gold table (BR-14, DP-07)",
    rule_sql=excluded_rows_sql([
        ("dimproperty", "gold_dimproperty AS x", "x.PropertyKey", "x.PortfolioCode"),
        ("dimunit", "gold_dimunit AS x LEFT JOIN LH_Silver.dbo.dim_unit AS s ON s.UnitId = x.UnitKey", "s.PropertyId", "x.PortfolioCode"),
        ("dimlease", "gold_dimlease AS x LEFT JOIN LH_Silver.dbo.dim_tenant AS s ON s.TenantId = x.TenantId", "s.PropertyId", "x.PortfolioCode"),
        ("factfinancial", "gold_factfinancial AS x", "x.PropertyKey", "x._portfolio"),
        ("factarrears", "gold_factarrears AS x", "x.PropertyKey", "x._portfolio"),
        ("factleaseactivity", "gold_factleaseactivity AS x", "x.PropertyKey", "x._portfolio"),
        ("factunitoccupancy", "gold_factunitoccupancy AS x", "x.PropertyKey", "x._portfolio"),
    ]),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-09 A manager change keeps one history
# For a property in `config.property_manager`, every fact row must be under the property's one key (the current manager's) and in a month of the row's company, both ends inclusive (BR-20). Failed rows = rows under an old key or outside the months of their company. With no rows in the table the rule passes.

# CELL ********************

seed_dq_rule(
    rule_id="GD-09",
    check_name="gold_manager_change_months",
    layer="GOLD",
    entity="all Gold facts",
    severity="error",
    description="A property in config.property_manager has one key and each company only its own months (BR-20, DP-06)",
    rule_sql=manager_change_sql(GOLD_FACTS),
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## GD-10 One budget book per portfolio
# A Budget amount counts once: `FactFinancial` has at most one Budget row per portfolio, property, account and month, whatever the book. Failed rows = the extra rows (a second budget book in `config.portfolio_book` doubles the budget).

# CELL ********************

seed_dq_rule(
    rule_id="GD-10",
    check_name="gold_budget_single_book",
    layer="GOLD",
    entity="factfinancial",
    severity="error",
    description="One Budget row per portfolio, property, account and month: a second budget book would be counted twice",
    rule_sql="""\
SELECT x.portfolio AS portfolio, SUM(x.n - 1) AS failed_rows, SUM(x.n) AS checked_rows
FROM (SELECT _portfolio AS portfolio, PortfolioKey, PropertyKey, AccountKey, MonthKey, COUNT(*) AS n
      FROM gold_factfinancial WHERE AmountType = 'Budget'
      GROUP BY _portfolio, PortfolioKey, PropertyKey, AccountKey, MonthKey) AS x
GROUP BY x.portfolio""",
)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
