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

# # NB_Gold_Build
# Builds every Gold table into staging (`LH_Gold.stg`). It does not touch `LH_Gold.dbo`.
# 
# `PL_Gold_Load` runs it first, then `NB_Gold_Check` and `NB_Gold_Publish`. It returns the load mode and the **windows** (which portfolios and months this run replaces), and the pipeline passes them on.
# 
# Log: `WH_Config.log.gold_run`, one row per table.

# PARAMETERS CELL ********************

run_id = ""                 # required: the pipeline run id
load_mode = "incremental"   # incremental: only the months Silver loaded since the last Gold load; full: everything
portfolios = ""             # backfill (overrides load_mode): letters or database ids, "A,B" or "8,15"; empty = all
from_month = ""             # backfill: yyyy-MM-dd, empty = from the first month
to_month = ""               # backfill: yyyy-MM-dd, empty = up to the last month

# CELL ********************

%run NB_Gold_Common

# MARKDOWN ********************

# ## Step 1: Which months
# Works out the windows of this run: a backfill takes them from the parameters, an incremental load from the Silver log.

# CELL ********************

portfolio_ids = load_config()


def portfolio_number(text):
    """"8" or "A" -> 8"""
    text = text.strip().upper()
    if not text.isdigit() and text not in portfolio_ids:
        raise ValueError(f"unknown portfolio '{text}': use its letter (portfolio_id) or its number (database_id)")
    return int(text) if text.isdigit() else portfolio_ids[text]


def silver_windows():
    """Per portfolio, the earliest month Silver loaded since the last good Gold load. None = no good Gold load yet.
    One hour of overlap: a Silver load that ended while that Gold load started is not missed (building a month twice is harmless)."""
    spark.read.synapsesql("WH_Config.log.gold_run").createOrReplaceTempView("gold_run_log")
    spark.read.synapsesql("WH_Config.log.etl_log").createOrReplaceTempView("silver_load_log")
    spark.sql("""
        SELECT MAX(started) AS started FROM (
            SELECT run_id, MIN(log_ts) AS started FROM gold_run_log GROUP BY run_id
            HAVING MAX(CASE WHEN load_mode IN ('incremental', 'full') THEN 1 ELSE 0 END) = 1
               AND MAX(CASE WHEN status = 'Succeeded' THEN 1 ELSE 0 END) = 1
               AND MAX(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) = 0) AS good_loads""").createOrReplaceTempView("last_gold_load")
    if spark.table("last_gold_load").collect()[0]["started"] is None:
        return None
    # a Silver load without a from_date loaded everything, so its portfolio gets no first month
    return [row.asDict() for row in spark.sql("""
        SELECT p.database_id AS portfolio,
               CASE WHEN COUNT(s.from_date) = COUNT(*) THEN DATE_FORMAT(MIN(TRUNC(CAST(s.from_date AS DATE), 'MM')), 'yyyy-MM-dd') END AS from_month,
               '' AS to_month
        FROM silver_load_log AS s
        JOIN cfg_portfolio AS p ON p.portfolio_id = s.portfolio_id
        WHERE s.status = 'Silver succeeded'
          AND s.log_ts >= (SELECT started FROM last_gold_load) - INTERVAL 1 HOUR
        GROUP BY p.database_id
        ORDER BY p.database_id""").collect()]


if portfolios.strip() or from_month.strip() or to_month.strip():
    load_mode = "backfill"
    numbers = [portfolio_number(x) for x in portfolios.split(",") if x.strip()] or [None]  # None = all portfolios
    windows = json.dumps([{"portfolio": n, "from_month": from_month.strip(), "to_month": to_month.strip()} for n in numbers])
elif load_mode == "full":
    windows = ""
elif load_mode == "incremental":
    found = silver_windows()
    load_mode, windows = ("full", "") if found is None else ("incremental", json.dumps(found))
else:
    raise ValueError("load_mode must be incremental or full")

gold_scope = gold_scope_of(windows)
print(f"load_mode={load_mode} windows={windows or 'all'}")

# MARKDOWN ********************

# ## Step 2: Build into staging
# Runs the SQL of each control row and saves the result as `stg.stg_<table>`. A fact keeps only the rows of this run's windows. `property_scope` goes first, because the other builders read it.
# 
# Basic checks: the table is not empty, and no two rows have the same business key.

# CELL ********************

def build(t):
    partial = t["type"] == "FACT" and gold_scope  # only the rows of the windows
    df = spark.sql(t["builder_sql"])
    if partial:
        df = df.where(gold_scope)
    df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(t["staging"])

    staged = spark.read.table(t["staging"])
    rows = staged.count()
    if t["type"] == "VIEW":  # the other builders read it by its name
        staged.createOrReplaceTempView(t["target_table"])
        return {"status": "Staged", "stg_rows": rows}
    if rows == 0 and not partial:  # a partial load can have no new rows
        raise ValueError("basic check: no rows")
    repeated = rows - staged.select(*[c.strip() for c in t["business_key"].split(",")]).distinct().count()
    if repeated:
        raise ValueError(f"basic check: {repeated} rows repeat the grain ({t['business_key']})")
    return {"status": "Staged", "stg_rows": rows}


log_rows = run_tables(build, views)  # property scope first, the tables read it
if all(row["status"] == "Staged" for row in log_rows):
    log_rows += run_tables(build, tables)
write_log(log_rows, "failed to build, nothing was published")

result = {"tables": len(tables), "load_mode": load_mode, "windows": windows, "seconds": round(time.time() - start_time)}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))
