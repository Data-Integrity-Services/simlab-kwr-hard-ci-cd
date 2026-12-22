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

# # NB_Gold_Table
# Builds the Gold tables in staging (`LH_Gold.stg`), checks them, then copies them to `LH_Gold.dbo`. If the build or the check fails, `LH_Gold.dbo` is not touched.
# 
# `PL_Gold_Load` runs this notebook three times, one time per `step`:
# 
# | Step | What it does | Pipeline activity |
# |---|---|---|
# | build | runs the SQL of every table, writes `stg.stg_<table>` | Build_Gold |
# | check | runs the active Silver and Gold rules | Check_Gold |
# | publish | copies staging to `dbo` and saves the refresh time | Publish_Gold |
# 
# The notebook also opens and closes the incidents, refreshes the data-trust tables and logs a failure, with the stored procedures of `WH_Config`.
# 
# Logs: `WH_Config.log.gold_run` (one row per table and step) and `WH_Config.log.dq_result` (one row per rule and portfolio).

# PARAMETERS CELL ********************

run_id = ""                 # required: the pipeline run id
load_mode = "incremental"   # incremental: only the months Silver loaded since the last Gold load; full: everything
portfolios = ""             # backfill (overrides load_mode): letters or database ids, "A,B" or "8,15"; empty = all
from_month = ""             # backfill: yyyy-MM-dd, empty = from the first month
to_month = ""               # backfill: yyyy-MM-dd, empty = up to the last month
step = "all"                # all | build | check | publish
run_dq = "true"             # false skips the check
windows = ""                # check and publish: the windows JSON that the build returned

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Reads the control rows, loads the config tables that the builder SQL uses, and works out the **windows**: which portfolios and months this run replaces.

# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
import sempy.fabric as fabric
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

start_time = time.time()
step = step.strip().lower()
check_wanted = step in ("all", "check") and str(run_dq).strip().lower() not in ("false", "0", "no", "off", "")
if not run_id:
    raise ValueError("run_id is required")
if step not in ("all", "build", "check", "publish"):
    raise ValueError("step must be all, build, check or publish")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")  # final Gold tables
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")  # staging tables

# the control table: one row per table, with its SQL
control = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
           .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]
for t in control:
    t["type"] = t["object_type"].upper()  # VIEW, DIM or FACT
    t["staging"] = f"LH_Gold.stg.stg_{t['target_table']}"
    t["gold"] = f"LH_Gold.dbo.{t['target_table']}"
views = [t for t in control if t["type"] == "VIEW"]
tables = [t for t in control if t["type"] != "VIEW"]


def config_view(table, columns, where="TRUE", optional=False):
    """The WH_Config table (through its LH_Gold.cfg shortcut) as the temp view cfg_<table>. An optional table may not exist yet: empty view."""
    if optional and not spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
        df = spark.createDataFrame([], columns)
    else:
        names_types = [c.split() for c in columns.split(", ")]
        df = spark.table(f"LH_Gold.cfg.{table}").where(where).selectExpr(*[f"CAST({n} AS {t}) AS {n}" for n, t in names_types])
    df.createOrReplaceTempView(f"cfg_{table}")


config_view("portfolio", "portfolio_id string, portfolio_name string, database_id bigint",
            where="CAST(enabled AS INT) = 1 AND database_id IS NOT NULL")
config_view("portfolio_book", "portfolio_id string, amount_type string, book string")
config_view("property_exclusion", "portfolio_id string, property_id bigint, property_code string", optional=True)  # BR-14
config_view("property_manager", "kw_property_code string, portfolio_id string, property_id bigint, "
            "valid_from_month date, valid_to_month date", optional=True)  # BR-20
portfolio_ids = {row["portfolio_id"]: int(row["database_id"]) for row in spark.table("cfg_portfolio").collect()}  # {"A": 8, ...}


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


if step in ("check", "publish"):  # same windows as the build
    load_mode = load_mode.strip().lower()
elif portfolios.strip() or from_month.strip() or to_month.strip():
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


def scope_of(month_column, portfolio_condition):
    """The windows as one SQL condition: "" = all rows (full load), FALSE = nothing changed."""
    def month_start(text):
        return datetime.strptime(text.strip(), "%Y-%m-%d").strftime("%Y-%m-01")

    if not windows.strip():
        return ""
    conditions = []
    for w in json.loads(windows):
        parts = [portfolio_condition(int(w["portfolio"]))] if w.get("portfolio") else []
        parts += [f"{month_column} >= DATE '{month_start(w['from_month'])}'"] if w.get("from_month") else []
        parts += [f"{month_column} <= DATE '{month_start(w['to_month'])}'"] if w.get("to_month") else []
        conditions.append("(" + (" AND ".join(parts) or "TRUE") + ")")
    return " OR ".join(conditions) or "FALSE"


letters = {number: letter for letter, number in portfolio_ids.items()}
gold_scope = scope_of("MonthDate", lambda number: f"PortfolioKey = {number}")
silver_scope = scope_of("Month", lambda number: f"_portfolio = '{letters.get(number)}'")  # the same rows in Silver
print(f"step={step} load_mode={load_mode} check={check_wanted} windows={windows or 'all'}")


def run_tables(work, rows):
    """Runs work(t) for every table, 8 at a time, and returns the log rows. An error becomes a Failed row, so the other tables still finish."""
    def run_one(t):
        try:
            result = work(t)
        except Exception as e:
            result = {"status": "Failed", "error": str(e)[:4000]}
        return {"run_id": run_id, "target_table": t["target_table"], "object_type": t["type"], "stg_rows": None, "gold_rows": None, "error": None,
                "load_mode": load_mode, "log_ts": utc_now(), **result}

    with ThreadPoolExecutor(8) as pool:
        return list(pool.map(run_one, rows))


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def call_procedure(name, *values):
    """Runs a stored procedure of WH_Config (the one in this workspace)."""
    workspace = notebookutils.runtime.context["currentWorkspaceId"]
    warehouses = fabric.FabricRestClient().get(f"v1/workspaces/{workspace}/warehouses").json()["value"]
    server = next(w["properties"]["connectionString"] for w in warehouses if w["displayName"] == "WH_Config")
    java = spark._sc._gateway.jvm.java
    login = java.util.Properties()
    login.setProperty("accessToken", notebookutils.credentials.getToken("https://database.windows.net/"))
    connection = java.sql.DriverManager.getConnection(f"jdbc:sqlserver://{server}:1433;database=WH_Config;encrypt=true", login)
    try:
        call = connection.prepareCall(f"{{call {name}({', '.join('?' * len(values))})}}")
        for position, value in enumerate(values, 1):
            call.setString(position, value)
        more = call.execute()
        while more or call.getUpdateCount() != -1:  # read every result, so an error in a later statement is not missed
            more = call.getMoreResults()
    finally:
        connection.close()


def write_log(log_rows, problem):
    """Adds the log rows to log.gold_run, then stops the notebook if a table failed."""
    spark.createDataFrame(log_rows, "run_id string, target_table string, object_type string, status string, stg_rows bigint, "
                          "gold_rows bigint, error string, log_ts timestamp, load_mode string").write.mode("append").synapsesql("WH_Config.log.gold_run")
    failed = [row for row in log_rows if row["status"] == "Failed"]
    if failed:
        raise Exception(f"NB_Gold_Table: {len(failed)} table(s) {problem}: " + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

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


def build_all():
    """Property scope first, then all tables."""
    log_rows = run_tables(build, views)
    if all(row["status"] == "Staged" for row in log_rows):
        log_rows += run_tables(build, tables)
    write_log(log_rows, "failed to build, nothing was published")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Check
# Runs the active rules of `config.dq_rule`: Gold rules on the staging tables, Silver rules on `LH_Silver` and the load logs. Writes the results to `log.dq_result`. A failed **error** rule stops the run here, before anything is published. A failed **warning** rule is only logged.
# 
# The incidents follow from these results (Step 5).
# 
# To switch it off: `run_dq = false` for one run, or `is_active = 0` for one rule.

# CELL ********************

def check_rule(rule):
    """Runs the SQL of one rule. It returns one row per portfolio: portfolio, failed_rows, checked_rows and sometimes detail."""
    def result(status, portfolio=None, failed=None, checked=None, message=None):
        return {"run_id": run_id, **{c: rule[c] for c in ("rule_id", "check_name", "layer", "entity", "severity")}, "portfolio": portfolio,
                "status": status, "failed_rows": failed, "checked_rows": checked, "message": message, "log_ts": utc_now()}

    if "lh_gold.dbo" in rule["rule_sql"].lower():
        return [result("Error", message="rule references LH_Gold.dbo instead of gold_<table> view")]
    try:
        rows = [row.asDict() for row in spark.sql(rule["rule_sql"]).collect()]
    except Exception as e:
        return [result("Error", message=str(e).splitlines()[0][:500])]

    results = []
    for row in rows:
        failed, checked = int(row["failed_rows"] or 0), int(row["checked_rows"] or 0)
        too_many = failed > 0 and failed * 100 > float(rule["max_failed_pct"]) * checked
        status = "Passed" if not too_many else "Failed" if rule["severity"] == "error" else "Warning"
        portfolio, detail = (None if row.get(c) is None else str(row[c])[:4000] for c in ("portfolio", "detail"))
        results.append(result(status, portfolio, failed, checked, detail))
    return results or [result("Passed", checked=0, message="no rows to check")]


def check_all():
    """Runs the rules, writes the results, and stops the run when an error rule failed."""
    # the names that the rules use: gold_<table> = staging, silver_<table> = the same months in Silver
    for t in views:
        spark.read.table(t["staging"]).createOrReplaceTempView(t["target_table"])
    for t in tables:
        spark.read.table(t["staging"]).createOrReplaceTempView(f"gold_{t['target_table'].lower()}")
    for name in ("fact_tenantaging", "fact_leasemeasures", "fact_unitmeasures"):
        spark.read.table(f"LH_Silver.dbo.{name}").where(silver_scope or "TRUE").createOrReplaceTempView(f"silver_{name}")

    # the load logs for SV-04, SV-05 and SV-06; when one is missing, only its rules get the status Error
    for view, table in (("cfg_load_log", "log.etl_log"), ("cfg_load_window", "config.load_window")):
        try:
            spark.read.synapsesql(f"WH_Config.{table}").createOrReplaceTempView(view)
        except Exception as e:
            print(f"{view} not created: {str(e)[:200]}")

    rules = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.dq_rule")
             .where("CAST(is_active AS INT) = 1").orderBy("rule_id").collect()]
    if gold_scope:  # GD-07 wants every portfolio in Gold; a partial load only stages some of them
        rules = [rule for rule in rules if rule["rule_id"] != "GD-07"]
    with ThreadPoolExecutor(4) as pool:
        results = [row for rows in pool.map(check_rule, rules) for row in rows]
    if results:
        spark.createDataFrame(results, "run_id string, rule_id string, check_name string, layer string, entity string, severity string, portfolio string, "
                              "status string, failed_rows bigint, checked_rows bigint, message string, log_ts timestamp").write.mode("append").synapsesql("WH_Config.log.dq_result")

    stopping = [row for row in results if row["severity"] == "error" and row["status"] in ("Failed", "Error")]
    if stopping:
        names = sorted({f"{row['rule_id']} {row['check_name']} ({row['portfolio'] or 'all'})" for row in stopping})
        raise Exception(f"NB_Gold_Table: DQ stopped the publish, {len(stopping)} error result(s): " + "; ".join(names)[:1500])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Publish
# Copies staging to `LH_Gold.dbo`. A dimension, or a fact in a full load, is replaced completely. In a partial load, only the rows of the windows are replaced, in one commit (`replaceWhere`).
# 
# A partial load needs the same columns in staging and Gold. If one table differs, **nothing** is published: run a full load after a column change.

# CELL ********************

def is_partial(t):
    return t["type"] == "FACT" and gold_scope and spark.catalog.tableExists(t["gold"])


def other_columns(t):
    staging, gold = ({c.lower() for c in spark.read.table(t[place]).columns} for place in ("staging", "gold"))
    return staging != gold


def refuse(t):
    raise ValueError(f"{t['staging']} has other columns than {t['gold']}: run a full load (load_mode full) after a column change")


def publish(t):
    staged = spark.read.table(t["staging"])
    writer = staged.write.format("delta").mode("overwrite")
    if not is_partial(t):
        writer.option("overwriteSchema", "true").saveAsTable(t["gold"])
    elif gold_scope != "FALSE":  # FALSE: nothing changed, leave the fact alone
        writer.option("replaceWhere", gold_scope).saveAsTable(t["gold"])

    grain = (t["grain"] or "").replace("\\", "\\\\").replace("'", "\\'")
    spark.sql(f"COMMENT ON TABLE {t['gold']} IS '{grain}'")  # what one row means
    return {"status": "Succeeded", "stg_rows": staged.count(), "gold_rows": spark.read.table(t["gold"]).count()}


def publish_all():
    """Refuses everything when one fact has other columns, else copies every table."""
    not_ready = [t for t in tables if is_partial(t) and other_columns(t)]
    write_log(run_tables(refuse, not_ready) if not_ready else run_tables(publish, tables), "failed to publish")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 5: Run
# Runs the chosen step. After the publish it saves the refresh time (`usp_gold_finish`).
# 
# After a publish or a failure it opens or closes the incidents of this run (`usp_incident_from_dq`) and refreshes the data-trust tables (`usp_trust_snapshot`). A failure is also logged in `log.gold_run`, and the notebook fails, so the next activity does not start.
# 
# It returns the load mode and the windows. `PL_Gold_Load` passes them to the check and to the publish.

# CELL ********************

trust_procedures = [("config.usp_incident_from_dq", run_id), ("log.usp_trust_snapshot",)]

try:
    if step in ("all", "build"):
        build_all()
    if check_wanted:
        check_all()
    if step in ("all", "publish"):
        publish_all()
        call_procedure("config.usp_gold_finish", run_id, portfolios, from_month, to_month, windows)
except Exception as error:
    for procedure in trust_procedures + [("config.usp_gold_log_failed", run_id, str(error)[:1000])]:
        try:
            call_procedure(*procedure)
        except Exception as e:  # usp_gold_log_failed always ends with an error; show the first one below
            print(f"{procedure[0]}: {str(e)[:300]}")
    raise

if step in ("all", "publish"):
    for procedure in trust_procedures:
        call_procedure(*procedure)

result = {"step": step, "tables": len(tables), "load_mode": load_mode, "seconds": round(time.time() - start_time),
          "windows": windows, "checked": check_wanted}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
