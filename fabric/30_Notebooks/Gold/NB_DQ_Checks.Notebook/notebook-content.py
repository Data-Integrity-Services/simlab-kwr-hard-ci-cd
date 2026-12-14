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
# 2. Runs every rule on Silver or Gold. A rule query returns one row per portfolio: `portfolio`, `failed_rows`, `checked_rows` (and an optional `detail`).
# 3. Gives every row a status: **Passed**, **Warning** (a warning rule found failed rows), **Failed** (an error rule found failed rows) or **Error** (the rule's SQL could not run).
# 4. Writes one row per rule and portfolio to `WH_Config.log.dq_result`.
# 5. If an **error** rule failed, the notebook fails at the end, so the pipeline run fails and `Finish_Gold` does not run: `refresh_info` keeps the time of the last build that passed. The Gold tables are already built at that point. Warnings never stop a run.
# 
# **Inputs** (set by `PL_DQ_Checks`): `run_id`, and `layer` = `SILVER`, `GOLD`, or empty for all rules.
# 
# **Read the results:** `log.dq_result` has every row of every run. `log.v_dq_status` shows the status per portfolio for the latest run of each layer.

# PARAMETERS CELL ********************

run_id = ""
layer = ""      # SILVER, GOLD, or empty = all rules

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Loads the two config views that rules may use (`cfg_portfolio`: the enabled portfolios, `cfg_load_log`: the load log), and checks the inputs.

# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pyspark.sql import functions as F


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


run_id = run_id or "manual-" + utc_now().strftime("%Y%m%d%H%M%S")
layer = layer.strip().upper()
if layer not in ("", "SILVER", "GOLD"):
    raise ValueError("layer must be SILVER, GOLD or empty")

# enabled portfolios (through the read-only shortcut in LH_Gold.cfg) and the load log of WH_Config
spark.table("LH_Gold.cfg.portfolio") \
    .where("CAST(enabled AS INT) = 1 AND database_id IS NOT NULL") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(portfolio_name AS STRING) AS portfolio_name",
                "CAST(database_id AS BIGINT) AS database_id") \
    .createOrReplaceTempView("cfg_portfolio")
spark.read.synapsesql("WH_Config.log.etl_log") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(status AS STRING) AS status",
                "CAST(log_ts AS TIMESTAMP) AS log_ts") \
    .createOrReplaceTempView("cfg_load_log")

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

# CELL ********************

def check_rule(rule):
    def result(status, portfolio=None, failed=None, checked=None, message=None):
        return {"run_id": run_id, "rule_id": rule["rule_id"], "check_name": rule["check_name"], "layer": rule["layer"],
                "entity": rule["entity"], "severity": rule["severity"], "portfolio": portfolio, "status": status,
                "failed_rows": failed, "checked_rows": checked, "message": message, "log_ts": utc_now()}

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
rules = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.dq_rule")
         .where(rule_filter).orderBy(F.col("layer").desc(), "rule_id").collect()]

with ThreadPoolExecutor(4) as pool:
    results = [row for rule_rows in pool.map(check_rule, rules) for row in rule_rows]

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the results and finish
# Adds all result rows to `WH_Config.log.dq_result` in one write. If an error rule failed (or could not run), the notebook fails, so the pipeline run shows it and the next step does not start.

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

print(json.dumps({"run_id": run_id, "rules": len(rules), **counts}))
notebookutils.notebook.exit(json.dumps({"rules": len(rules), **counts}))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
