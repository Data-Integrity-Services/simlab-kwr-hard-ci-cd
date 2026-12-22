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

# # NB_Gold_Table
# Loads Gold with decoupled Write-Audit-Publish stages: builds into **staging** (`LH_Gold.stg`), checks active `GOLD` data-quality rules on staging, and publishes to `LH_Gold.dbo`.
# 
# 1. **Settings:** reads `WH_Config.config.gold_control`, loads config views, and determines the fact windows (`incremental`, `full`, or `backfill`).
# 2. **Build (`step=build` or `all`):** builds `property_scope` and all enabled tables into `LH_Gold.stg.stg_<table>` (8 in parallel). Any build failure stops the run before publish.
# 2.5. **Check staging (`step=check` or `all` when `run_dq=true`):** runs all active `GOLD` rules from `WH_Config.config.dq_rule` against `LH_Gold.stg` (scoping `GD-03`'s Silver views to the same incremental windows, skipping `GD-07` on partial loads) and logs to `WH_Config.log.dq_result` under this `run_id`. Any error rule failure stops publish. Can be deactivated per run (`run_dq=false`), in the pipeline canvas (`Check_Gold_DQ`), or per rule (`config.dq_rule.is_active=0`).
# 3. **Publish (`step=publish` or `all`):** copies each staging table to `LH_Gold.dbo` (full replace for dims/full loads, `replaceWhere` for incremental/backfill facts).
# 4. Writes one row per table to `WH_Config.log.gold_run` (**Staged**, then **Succeeded** or **Failed**) and returns the windows JSON for `PL_Gold_Load`.


# PARAMETERS CELL ********************

run_id = ""                 # required: the pipeline run id
load_mode = "incremental"   # incremental: only the months Silver loaded since the last Gold load; full: everything
portfolios = ""             # backfill (overrides load_mode): comma-separated portfolio letters (A, B) or numbers (database ids: 8, 15), empty = all
from_month = ""             # backfill: yyyy-MM-dd, empty = from the first month
to_month = ""               # backfill: yyyy-MM-dd, empty = up to the last month
step = "all"                # all | build | check | publish (PL_Gold_Load runs build -> toggleable Check_Gold_DQ -> publish)
run_dq = "true"             # when step=all: true runs Step 2.5 staging DQ before publish; false skips it
windows = ""                # optional JSON windows passed from build to check/publish so all stages use the exact same slice

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Checks the inputs and reads the control rows. Then loads the config the builder SQL reads: portfolios, reporting books, the exclusion list (BR-14) and the manager changes (BR-20). Last, works out the fact windows of this run (see `load_mode` above).


# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

start_time = time.time()
if not run_id:
    raise ValueError("run_id is required")
step = str(step or "all").strip().lower()
if step not in ("all", "build", "check", "publish"):
    raise ValueError("step must be all, build, check or publish")
run_dq_enabled = str(run_dq).strip().lower() not in ("false", "0", "no", "off", "")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")  # final Gold tables
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")  # staging tables


def month_start(text):
    return datetime.strptime(text.strip(), "%Y-%m-%d").strftime("%Y-%m-01")


NO_CHANGE = "FALSE"  # the scope of a run in which no fact changed


def scope_of(windows):
    """The fact rows a run replaces, as one SQL condition. windows: "" = all rows (full load), "[]" = none,
    else a JSON list of {"portfolio", "from_month", "to_month"} (empty month = no limit)."""
    if not windows.strip():
        return ""
    conditions = []
    for w in json.loads(windows):
        parts = [f"PortfolioKey = {int(w['portfolio'])}"] if w.get("portfolio") not in (None, "") else []
        if w.get("from_month"):
            parts.append(f"MonthDate >= DATE '{month_start(w['from_month'])}'")
        if w.get("to_month"):
            parts.append(f"MonthDate <= DATE '{month_start(w['to_month'])}'")
        conditions.append("(" + (" AND ".join(parts) or "TRUE") + ")")
    return " OR ".join(conditions) or NO_CHANGE


def silver_scope_of(windows):
    """The matching Silver fact filter (using _portfolio and Month) for staging GD-03 checks."""
    if not windows.strip():
        return ""
    pmap = {int(r["database_id"]): r["portfolio_id"] for r in spark.table("cfg_portfolio").collect()}
    conditions = []
    for w in json.loads(windows):
        parts = []
        if w.get("portfolio") not in (None, ""):
            pid = pmap.get(int(w["portfolio"]))
            if not pid:
                parts.append("FALSE")
            else:
                parts.append(f"_portfolio = '{pid}'")
        if w.get("from_month"):
            parts.append(f"Month >= DATE '{month_start(w['from_month'])}'")
        if w.get("to_month"):
            parts.append(f"Month <= DATE '{month_start(w['to_month'])}'")
        conditions.append("(" + (" AND ".join(parts) or "TRUE") + ")")
    return " OR ".join(conditions) or NO_CHANGE


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def log_row(control_row, status, staging_rows=None, gold_rows=None, error=None):
    return {"run_id": run_id, "target_table": control_row["target_table"], "object_type": control_row["object_type"].upper(),
            "status": status, "stg_rows": staging_rows, "gold_rows": gold_rows,
            "error": None if error is None else error[:4000], "log_ts": utc_now(), "load_mode": LOAD_MODE}


LOG_COLUMNS = ("run_id string, target_table string, object_type string, status string, "
               "stg_rows bigint, gold_rows bigint, error string, log_ts timestamp, load_mode string")


def write_log(log_rows):
    spark.createDataFrame(log_rows, LOG_COLUMNS).write.mode("append").synapsesql("WH_Config.log.gold_run")


control_rows = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
                .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]
view_rows = [row for row in control_rows if row["object_type"].upper() == "VIEW"]
table_rows = [row for row in control_rows if row["object_type"].upper() != "VIEW"]
def config_view(table, view, columns):
    """A WH_Config table (through its LH_Gold.cfg shortcut) as a temp view. Empty while the table does not exist yet."""
    if spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
        spark.table(f"LH_Gold.cfg.{table}").createOrReplaceTempView(view)
    else:
        spark.createDataFrame([], columns).createOrReplaceTempView(view)


# portfolios and reporting books from WH_Config, read through the read-only shortcuts in LH_Gold.cfg
spark.table("LH_Gold.cfg.portfolio") \
    .where("CAST(enabled AS INT) = 1 AND database_id IS NOT NULL") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(portfolio_name AS STRING) AS portfolio_name",
                "CAST(database_id AS BIGINT) AS database_id") \
    .createOrReplaceTempView("cfg_portfolio")
spark.table("LH_Gold.cfg.portfolio_book") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(amount_type AS STRING) AS amount_type",
                "CAST(book AS STRING) AS book") \
    .createOrReplaceTempView("cfg_portfolio_book")
# Gold rules: the exclusion list (BR-14) and manager changes (BR-20), config tables of the Silver track (DR-09, DR-10)
config_view("property_exclusion", "cfg_property_exclusion", "portfolio_id string, property_id bigint, property_code string")
config_view("property_manager", "cfg_property_manager",
            "kw_property_code string, portfolio_id string, property_id bigint, valid_from_month date, valid_to_month date")


def silver_windows():
    """incremental: per portfolio, the earliest month of the Silver loads since the last good incremental or full Gold load.
    None when there is no such Gold load yet (then the run is a full load).
    One hour of overlap, so a Silver load that ended while that Gold load started is not missed (a month built twice is harmless)."""
    spark.read.synapsesql("WH_Config.log.gold_run").createOrReplaceTempView("gold_run_log")
    spark.read.synapsesql("WH_Config.log.etl_log").createOrReplaceTempView("silver_load_log")
    spark.sql("""
        SELECT run_id, MIN(log_ts) AS started FROM gold_run_log GROUP BY run_id
        HAVING MAX(CASE WHEN load_mode IN ('incremental', 'full') THEN 1 ELSE 0 END) = 1
           AND MAX(CASE WHEN status = 'Succeeded' THEN 1 ELSE 0 END) = 1
           AND MAX(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) = 0""").createOrReplaceTempView("gold_loads")
    if spark.table("gold_loads").count() == 0:
        return None
    return [row.asDict() for row in spark.sql("""
        SELECT p.database_id AS portfolio,
               CASE WHEN COUNT(s.from_date) = COUNT(*) THEN DATE_FORMAT(MIN(TRUNC(CAST(s.from_date AS DATE), 'MM')), 'yyyy-MM-dd') END AS from_month,
               '' AS to_month
        FROM silver_load_log AS s
        JOIN cfg_portfolio AS p ON p.portfolio_id = s.portfolio_id
        WHERE s.status = 'Silver succeeded'
          AND s.log_ts >= (SELECT MAX(started) FROM gold_loads) - INTERVAL 1 HOUR
        GROUP BY p.database_id
        ORDER BY p.database_id""").collect()]


def portfolio_number(text):
    """A portfolio of a backfill as its number (database id): given as that number, or as its letter (portfolio_id, as in the load log)."""
    text = text.strip()
    if text.isdigit():
        return int(text)
    found = [row["database_id"] for row in spark.table("cfg_portfolio").where(f"portfolio_id = '{text.upper()}'").collect()] if text.isalnum() else []
    if not found:
        raise ValueError(f"unknown portfolio '{text}': use its letter (portfolio_id) or its number (database_id)")
    return int(found[0])


if step in ("check", "publish"):
    LOAD_MODE = (load_mode or "incremental").strip().lower()
    windows = "" if windows is None else str(windows)
elif portfolios.strip() or from_month.strip() or to_month.strip():
    LOAD_MODE = "backfill"
    ids = [portfolio_number(x) for x in portfolios.split(",") if x.strip()] or [None]
    windows = json.dumps([{"portfolio": i, "from_month": from_month.strip(), "to_month": to_month.strip()} for i in ids])
elif load_mode not in ("incremental", "full"):
    raise ValueError("load_mode must be incremental or full")
else:
    found = silver_windows() if load_mode == "incremental" else None
    LOAD_MODE, windows = ("full", "") if found is None else ("incremental", json.dumps(found))
scope_sql = scope_of(windows)
silver_scope_sql = silver_scope_of(windows)
print(f"step={step} load_mode={LOAD_MODE} run_dq={run_dq_enabled} windows={windows or 'all'}")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Build into staging
# `build_table` runs the builder SQL of one control row and writes the result to `LH_Gold.stg.stg_<table>`. A load that is not full keeps only the fact rows of its windows. A VIEW row (`property_scope`) is staged too, and then read from its staging table as a temporary view by the builders.
# 
# The views come first (`build_level` 0), because the builders read them; if a view fails, no table is built. Then the dimensions and facts, 8 at a time (they do not depend on each other: every builder reads only Silver, the config and `property_scope`).
# 
# The log gets one **Staged** row per table, or **Failed** with the error. One failed table stops the notebook here: Gold is not touched.


# CELL ********************

def basic_check(control_row, staged, rows):
    """The basic checks of the load (the full rules run weekly in PL_DQ_Weekly): a dimension or full fact is not empty, and the grain is unique."""
    kind = control_row["object_type"].upper()
    if kind == "VIEW":
        return None
    if rows == 0 and not (kind == "FACT" and scope_sql):  # an incremental fact can have no new months
        return "basic check: no rows"
    keys = [c.strip() for c in control_row["business_key"].split(",") if c.strip()]
    repeated = rows - staged.select(*keys).distinct().count() if keys else 0
    return f"basic check: {repeated} rows repeat the grain ({control_row['business_key']})" if repeated else None


def build_table(control_row):
    table_name = control_row["target_table"]
    table_type = control_row["object_type"].upper()  # VIEW, DIM or FACT
    staging_table = f"LH_Gold.stg.stg_{table_name}"
    try:
        df = spark.sql(control_row["builder_sql"])
        if table_type == "FACT" and scope_sql:
            df = df.where(scope_sql)
        df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(staging_table)
        staged = spark.read.table(staging_table)
        if table_type == "VIEW":  # the builders read the staged view
            staged.createOrReplaceTempView(table_name)
        rows = staged.count()
        problem = basic_check(control_row, staged, rows)
        if problem:
            raise ValueError(problem)
        return log_row(control_row, "Staged", rows)
    except Exception as e:
        return log_row(control_row, "Failed", error=str(e))


if step in ("all", "build"):
    log_rows = [build_table(row) for row in view_rows]
    if all(row["status"] == "Staged" for row in log_rows):
        with ThreadPoolExecutor(8) as pool:
            log_rows += list(pool.map(build_table, table_rows))
    write_log(log_rows)

    failed = [row for row in log_rows if row["status"] == "Failed"]
    if failed:
        raise Exception(f"NB_Gold_Table: {len(failed)} table(s) failed to build, nothing was published: "
                        + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2.5: Check staged data (before publish)
# Runs all active `GOLD` rules from `WH_Config.config.dq_rule` against the staged tables (`LH_Gold.stg.stg_<table>` mapped as `gold_<table>`), scoping `GD-03`'s Silver views (`silver_fact_*`) to the same incremental windows. On partial loads (`incremental` or `backfill`), `GD-07` is skipped because staging only contains changed portfolios.
# 
# Writes all results to `WH_Config.log.dq_result` under this `run_id`. Any error rule failure stops the run before Step 3 so `LH_Gold.dbo` is untouched.


# CELL ********************

dq_results = []
if step == "check" or (step == "all" and run_dq_enabled):
    # Ensure property_scope temp view is registered (required when step=check runs in its own activity)
    if spark.catalog.tableExists("LH_Gold.stg.stg_property_scope"):
        spark.read.table("LH_Gold.stg.stg_property_scope").createOrReplaceTempView("property_scope")
    elif view_rows:
        spark.sql(view_rows[0]["builder_sql"]).createOrReplaceTempView("property_scope")

    # Map gold_<table> views to LH_Gold.stg so DQ checks validate staged rows before publish
    for row in table_rows:
        tname = row["target_table"]
        spark.read.table(f"LH_Gold.stg.stg_{tname}").createOrReplaceTempView(f"gold_{tname.lower()}")

    for t in ("fact_tenantaging", "fact_leasemeasures", "fact_unitmeasures"):
        sdf = spark.read.table(f"LH_Silver.dbo.{t}")
        if silver_scope_sql:
            sdf = sdf.where(silver_scope_sql)
        sdf.createOrReplaceTempView(f"silver_{t}")

    dq_rules = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.dq_rule")
                .where("CAST(is_active AS INT) = 1 AND layer = 'GOLD'").collect()]
    if scope_sql:  # partial load: skip portfolio-presence check across all portfolios (runs on full + weekly dbo)
        dq_rules = [r for r in dq_rules if r["rule_id"] != "GD-07"]
    dq_rules.sort(key=lambda r: r["rule_id"])


    def check_staged_rule(rule):
        def result(status, portfolio=None, failed=None, checked=None, message=None):
            return {"run_id": run_id, "rule_id": rule["rule_id"], "check_name": rule["check_name"], "layer": rule["layer"],
                    "entity": rule["entity"], "severity": rule["severity"], "portfolio": portfolio, "status": status,
                    "failed_rows": failed, "checked_rows": checked, "message": message, "log_ts": utc_now()}

        if "lh_gold.dbo" in (rule["rule_sql"] or "").lower():
            return [result("Error", message="rule references LH_Gold.dbo instead of gold_<table> view")]
        try:
            rows = spark.sql(rule["rule_sql"]).collect()
        except Exception as e:
            return [result("Error", message=str(e).splitlines()[0][:500])]
        if not rows:
            return [result("Passed", checked=0, message="no rows to check")]

        out = []
        for row in rows:
            failed_n, checked_n = int(row["failed_rows"] or 0), int(row["checked_rows"] or 0)
            too_many = failed_n > 0 and failed_n * 100 > float(rule["max_failed_pct"]) * checked_n
            status = "Passed" if not too_many else ("Failed" if rule["severity"] == "error" else "Warning")
            portfolio = None if row["portfolio"] is None else str(row["portfolio"])
            detail = row["detail"] if "detail" in row.asDict() else None
            out.append(result(status, portfolio, failed_n, checked_n, None if detail is None else str(detail)[:4000]))
        return out


    with ThreadPoolExecutor(4) as pool:
        dq_results = [row for rule_rows in pool.map(check_staged_rule, dq_rules) for row in rule_rows]

    DQ_RESULT_COLUMNS = ("run_id string, rule_id string, check_name string, layer string, entity string, severity string, "
                         "portfolio string, status string, failed_rows bigint, checked_rows bigint, message string, log_ts timestamp")
    if dq_results:
        spark.createDataFrame(dq_results, DQ_RESULT_COLUMNS).write.mode("append").synapsesql("WH_Config.log.dq_result")

    stopping = [row for row in dq_results if row["severity"] == "error" and row["status"] in ("Failed", "Error")]
    if stopping:
        names = sorted({f"{row['rule_id']} {row['check_name']} ({row['portfolio'] or 'all'})" for row in stopping})
        raise Exception(f"NB_Gold_Table: DQ stopped the publish, {len(stopping)} error result(s): " + "; ".join(names)[:1500])
elif step == "all":
    print("Staging DQ deactivated for this run (run_dq=false)")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Publish to Gold
# `check_columns`: a load that is not full adds rows to the Gold fact, so the staged fact must have the same columns as it; after a column change run a full load. If one table does not pass, **nothing** is copied.
# 
# `publish_table` copies the staging table to `LH_Gold.dbo.<table>`. Dimensions are replaced completely. Facts are replaced completely after a full load; otherwise only the rows of the windows are replaced, in one commit (`replaceWhere`), and a fact is left alone when no window changed. It does not raise: it returns its log row, **Succeeded** with the Gold row count, or **Failed** with the error.


# CELL ********************

def check_columns(control_row):
    """None when the staged table can be published, else the reason why not."""
    staging_table = f"LH_Gold.stg.stg_{control_row['target_table']}"
    gold_table = f"LH_Gold.dbo.{control_row['target_table']}"
    if control_row["object_type"].upper() == "FACT" and scope_sql and spark.catalog.tableExists(gold_table):
        if sorted(c.lower() for c in spark.read.table(staging_table).columns) != sorted(c.lower() for c in spark.read.table(gold_table).columns):
            return f"{staging_table} has other columns than {gold_table}: run a full load (load_mode full) after a column change"


def publish_table(control_row):
    table_name = control_row["target_table"]
    table_type = control_row["object_type"].upper()  # DIM or FACT
    staging_table = f"LH_Gold.stg.stg_{table_name}"
    gold_table = f"LH_Gold.dbo.{table_name}"
    try:
        staged = spark.read.table(staging_table)
        staging_rows = staged.count()

        # copy staging to the Gold table: replace everything, or only the windows of a fact (one commit)
        if table_type == "DIM" or not scope_sql or not spark.catalog.tableExists(gold_table):
            staged.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(gold_table)
        elif scope_sql != NO_CHANGE:
            staged.write.format("delta").mode("overwrite").option("replaceWhere", scope_sql).saveAsTable(gold_table)

        # store the table's grain (what one row means) as the table comment
        grain = (control_row.get("grain") or "").replace("\\", "\\\\").replace("'", "\\'")
        spark.sql(f"COMMENT ON TABLE {gold_table} IS '{grain}'")

        return log_row(control_row, "Succeeded", staging_rows, spark.read.table(gold_table).count())
    except Exception as e:
        return log_row(control_row, "Failed", error=str(e))


if step in ("all", "publish"):
    problems = {row["target_table"]: check_columns(row) for row in table_rows}
    if any(problems.values()):  # one table is not ready: copy nothing
        log_rows = [log_row(row, "Failed", error=problems[row["target_table"]]) for row in table_rows if problems[row["target_table"]]]
    else:
        with ThreadPoolExecutor(8) as pool:
            log_rows = list(pool.map(publish_table, table_rows))
    write_log(log_rows)

    failed = [row for row in log_rows if row["status"] == "Failed"]
    if failed:
        raise Exception(f"NB_Gold_Table: {len(failed)} table(s) failed to publish: "
                        + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Finish
# Returns the windows of this run. `PL_Gold_Load` passes them to `Finish_Gold`, which records them in `log.gold_refresh` after a good run.


# CELL ********************

result = {"step": step, "tables": len(table_rows), "load_mode": LOAD_MODE, "seconds": round(time.time() - start_time),
          "windows": windows, "dq_rows": len(dq_results)}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
