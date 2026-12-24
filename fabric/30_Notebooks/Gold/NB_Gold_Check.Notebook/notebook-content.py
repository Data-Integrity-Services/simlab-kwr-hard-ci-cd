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

# # NB_Gold_Check
# Runs the active rules of `config.dq_rule` before the publish: Gold rules on the staging tables, Silver rules on `LH_Silver` and the load logs.
# 
# A failed **error** rule fails this notebook, so `NB_Gold_Publish` does not start. A failed **warning** rule is only logged.
# 
# To switch it off: `run_dq = false` for one run, or `is_active = 0` for one rule.
# 
# Log: `WH_Config.log.dq_result`, one row per rule and portfolio.

# PARAMETERS CELL ********************

run_id = ""                 # required: the pipeline run id
load_mode = "incremental"   # from NB_Gold_Build
windows = ""                # from NB_Gold_Build
run_dq = "true"             # false skips the check

# CELL ********************

if str(run_dq).strip().lower() in ("false", "0", "no", "off", ""):
    notebookutils.notebook.exit("skipped")

# CELL ********************

%run NB_Gold_Common

# CELL ********************

letters = {number: letter for letter, number in load_config().items()}
gold_scope = gold_scope_of(windows)
silver_scope = scope_of(windows, "Month", lambda number: f"_portfolio = '{letters.get(number)}'")  # the same rows in Silver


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

# CELL ********************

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
    raise Exception(f"Gold: DQ stopped the publish, {len(stopping)} error result(s): " + "; ".join(names)[:1500])

notebookutils.notebook.exit(json.dumps({"rules": len(rules), "results": len(results), "seconds": round(time.time() - start_time)}))
