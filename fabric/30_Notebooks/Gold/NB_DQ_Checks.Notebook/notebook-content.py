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

# # NB_DQ_Checks
# Runs the data-quality rules and stores the results.
# 
# **What it does**
# 1. Reads the active rules from `WH_Config.config.dq_rule` (one row per rule: layer, severity and a Spark SQL query).
# 2. Runs every rule of the chosen layer. A rule query returns one row per portfolio: `portfolio`, `failed_rows`, `checked_rows` (and an optional `detail`).
# 3. Gives every row a status: **Passed**, **Warning** (a warning rule found failed rows), **Failed** (an error rule found failed rows) or **Error** (the rule's SQL could not run).
# 4. Writes one row per rule and portfolio to `WH_Config.log.dq_result`.
# 5. If an **error** rule failed, the notebook fails at the end and the pipeline stops: no build after a failed Silver check, no publish after a failed Gold check. Warnings never stop a run.
# 
# **Which data a Gold rule reads.** Gold rules never read `LH_Gold.dbo` directly. They read the views `gold_<table>`, for example `gold_factfinancial`.
# - `source = dbo`: the views point at the published Gold.
# - `source = stage`: the views point at the Gold that publishing would produce: the staging tables of this run, and for a scoped run the published rows outside the scope plus the staged rows. This is how the pipeline checks data before it reaches Gold. A rule that still reads `LH_Gold.dbo` fails with an Error, so it can never check yesterday's data by mistake.
# 
# **Inputs** (set by `PL_Gold_Load`): `run_id`; `layer` = SILVER, GOLD, or empty for all rules; `source` = dbo or stage; `windows` = the fact windows the Gold build staged (needed for `source = stage`): "" = full load, "[]" = no fact changed.
# 
# **Read the results:** `log.dq_result` has every row of every run. `log.v_dq_status` shows the status per portfolio for the latest run of each layer.

# PARAMETERS CELL ********************

run_id = ""
layer = ""           # SILVER, GOLD, or empty = all rules
source = "dbo"       # dbo: Gold rules read the published Gold; stage: they read the staged tables (Gold as it will be after publishing)
windows = ""         # with source = stage: the fact windows the Gold build staged ("" = full load)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Checks the inputs and loads the config views that rules may use: `cfg_portfolio` (the enabled portfolios), `cfg_load_log` and `cfg_load_window` (the load log and the load windows), `cfg_property_exclusion` and `cfg_property_manager` (the Gold rules BR-14 and BR-20, config tables of the Silver track). For the Gold layer it also creates the views `gold_<table>` and `property_scope`.
# 
# The load log and the load windows belong to the Bronze and Silver tracks. If one of those tables changes (a column renamed or dropped), its view is not created and only the rules that use it (SV-04, SV-05, SV-06) get the status Error, which for them is only a warning. The run goes on.

# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


run_id = run_id or "manual-" + utc_now().strftime("%Y%m%d%H%M%S")
safe_run_id = run_id.replace("'", "''")
layer = layer.strip().upper()
source = source.strip().lower()
if layer not in ("", "SILVER", "GOLD"):
    raise ValueError("layer must be SILVER, GOLD or empty")
if source not in ("dbo", "stage"):
    raise ValueError("source must be dbo or stage")

# enabled portfolios (through the read-only shortcut in LH_Gold.cfg)
spark.table("LH_Gold.cfg.portfolio") \
    .where("CAST(enabled AS INT) = 1 AND database_id IS NOT NULL") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(portfolio_name AS STRING) AS portfolio_name",
                "CAST(database_id AS BIGINT) AS database_id") \
    .createOrReplaceTempView("cfg_portfolio")


def register_view(view, load):
    """A temp view over a table of another track. If that table changed, the view is skipped: only the rules that use it get the status Error."""
    try:
        load().createOrReplaceTempView(view)
    except Exception as e:
        print(f"view {view} not created: {str(e).splitlines()[0][:200]}")


register_view("cfg_load_log", lambda: spark.read.synapsesql("WH_Config.log.etl_log").selectExpr(
    "CAST(run_id AS STRING) AS run_id", "CAST(portfolio_id AS STRING) AS portfolio_id",
    "CAST(status AS STRING) AS status", "CAST(log_ts AS TIMESTAMP) AS log_ts"))
register_view("cfg_load_window", lambda: spark.read.synapsesql("WH_Config.config.load_window").selectExpr(
    "CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(next_start AS DATE) AS next_start",
    "CAST(run_id AS STRING) AS run_id", "CAST(saved_ts AS TIMESTAMP) AS saved_ts"))


def config_view(table, view, columns):
    """A WH_Config table (through its LH_Gold.cfg shortcut) as a temp view. Empty while the table does not exist yet."""
    if spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
        spark.table(f"LH_Gold.cfg.{table}").createOrReplaceTempView(view)
    else:
        spark.createDataFrame([], columns).createOrReplaceTempView(view)


# the Gold rules BR-14 and BR-20 are configured here; rules GD-08 and GD-09 check them
config_view("property_exclusion", "cfg_property_exclusion", "portfolio_id string, property_id bigint, property_code string")
config_view("property_manager", "cfg_property_manager",
            "kw_property_code string, portfolio_id string, property_id bigint, valid_from_month date, valid_to_month date")


def month_start(text):
    return datetime.strptime(text.strip(), "%Y-%m-%d").strftime("%Y-%m-01")


def scope_of(windows):
    """The fact rows the Gold run replaces, as in NB_Gold_Table: "" = all rows, "[]" = none, else a JSON list of windows."""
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
    return " OR ".join(conditions) or "FALSE"


scope_sql = scope_of(windows)


def register_gold_views():
    """The views gold_<table>: the Gold tables as the Gold rules see them, and property_scope."""
    control_rows = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
                    .where("CAST(load_enabled AS INT) = 1").collect()]
    for row in control_rows:
        name, kind = row["target_table"], row["object_type"].upper()
        if kind == "VIEW":
            continue
        gold, staging = f"LH_Gold.dbo.{name}", f"LH_Gold.stg.stg_{name}"
        if source == "stage":
            candidate = spark.read.table(staging)
            if candidate.where(f"_stg_run_id <> '{safe_run_id}'").count() > 0:
                raise Exception(f"{staging} holds rows of another run: build again")
            candidate = candidate.drop("_stg_run_id")
            if kind == "FACT" and scope_sql and spark.catalog.tableExists(gold):
                candidate = spark.read.table(gold).where(f"NOT ({scope_sql})").unionByName(candidate, allowMissingColumns=True)
        else:
            candidate = spark.read.table(gold)
        candidate.createOrReplaceTempView(f"gold_{name.lower()}")

    # property_scope (BR-14, BR-20) as the build used it, for the rules that compare Gold with Silver
    scope_rows = [row for row in control_rows if row["target_table"] == "property_scope"]
    if spark.catalog.tableExists("LH_Gold.stg.stg_property_scope"):
        spark.read.table("LH_Gold.stg.stg_property_scope").drop("_stg_run_id").createOrReplaceTempView("property_scope")
    elif scope_rows:  # no build yet: from its control row and the config of now
        spark.sql(scope_rows[0]["builder_sql"]).createOrReplaceTempView("property_scope")
    else:
        spark.sql("SELECT PropertyId, PropertyId AS PropertyKey, CAST(NULL AS DATE) AS valid_from, CAST(NULL AS DATE) AS valid_to, "
                  "false AS is_excluded FROM LH_Silver.dbo.dim_property").createOrReplaceTempView("property_scope")


if layer in ("", "GOLD"):
    register_gold_views()

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Check one rule
# `check_rule` runs the SQL of one rule and returns its result rows. It never raises: if the SQL fails, the result is one row with status Error and the error message.
# 
# A row fails when `failed_rows` is more than `max_failed_pct` percent of `checked_rows` (0 means any failed row). Then the status is Failed for an error rule and Warning for a warning rule.
# 
# With `source = stage` a rule that still reads `LH_Gold.dbo` gets the status Error: the views `gold_<table>` are the only way a rule may read Gold.

# CELL ********************

GOLD_DBO = re.compile(r"lh_gold\W+dbo\b", re.IGNORECASE)


def check_rule(rule):
    def result(status, portfolio=None, failed=None, checked=None, message=None):
        return {"run_id": run_id, "rule_id": rule["rule_id"], "check_name": rule["check_name"], "layer": rule["layer"],
                "entity": rule["entity"], "severity": rule["severity"], "portfolio": portfolio, "status": status,
                "failed_rows": failed, "checked_rows": checked, "message": message, "log_ts": utc_now()}

    if source == "stage" and GOLD_DBO.search(rule["rule_sql"]):
        return [result("Error", message="the rule reads LH_Gold.dbo, not the staged tables: read the gold_<table> views")]
    try:
        rows = spark.sql(rule["rule_sql"]).collect()
    except Exception as e:
        return [result("Error", message=str(e).splitlines()[0][:500])]
    if not rows:
        return [result("Passed", checked=0, message="no rows to check")]

    results = []
    for row in rows:
        failed, checked = int(row["failed_rows"] or 0), int(row["checked_rows"] or 0)
        too_many = failed > 0 and failed * 100 > float(rule["max_failed_pct"]) * checked
        status = "Passed" if not too_many else ("Failed" if rule["severity"] == "error" else "Warning")
        portfolio = None if row["portfolio"] is None else str(row["portfolio"])
        detail = row["detail"] if "detail" in row.asDict() else None
        results.append(result(status, portfolio, failed, checked, None if detail is None else str(detail)[:4000]))
    return results

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Check all rules (the loop)
# Reads the active rules of the chosen layer (Silver rules first) and checks them, 4 at a time.

# CELL ********************

rule_filter = "CAST(is_active AS INT) = 1" + (f" AND layer = '{layer}'" if layer else "")
rules = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.dq_rule").where(rule_filter).collect()]
rules.sort(key=lambda rule: (rule["layer"] != "SILVER", rule["rule_id"]))  # Silver rules first

with ThreadPoolExecutor(4) as pool:
    results = [row for rule_rows in pool.map(check_rule, rules) for row in rule_rows]

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the results and finish
# Adds all result rows to `WH_Config.log.dq_result` in one write. If an error rule failed (or could not run), the notebook fails, so the pipeline run shows it and the next activity does not start.

# CELL ********************

RESULT_COLUMNS = ("run_id string, rule_id string, check_name string, layer string, entity string, severity string, "
                  "portfolio string, status string, failed_rows bigint, checked_rows bigint, message string, log_ts timestamp")
if results:
    spark.createDataFrame(results, RESULT_COLUMNS).write.mode("append").synapsesql("WH_Config.log.dq_result")

counts = {status: sum(1 for row in results if row["status"] == status) for status in ("Passed", "Warning", "Failed", "Error")}
stopping = [row for row in results if row["severity"] == "error" and row["status"] in ("Failed", "Error")]
if stopping:
    names = sorted({f"{row['rule_id']} {row['check_name']} ({row['portfolio'] or 'all'})" for row in stopping})
    raise Exception(f"DQ stopped the run, {len(stopping)} error result(s): " + "; ".join(names)[:1500])

summary = {"layer": layer or "all", "source": source, "rules": len(rules), **counts}
print(json.dumps({"run_id": run_id, **summary}))
notebookutils.notebook.exit(json.dumps(summary))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
