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

# # NB_Gold_Publish
# Copies the staged Gold tables to `LH_Gold.dbo`. Runs in `PL_Gold_Load` only after `NB_Gold_Table` staged them and `NB_DQ_Checks` passed.
# 
# 1. Refuses to run unless every table was staged by this run: every enabled table needs a `Staged` row in `log.gold_run`, and every staging table must hold only this run's rows (a scoped run also needs its rows inside the scope). If one table is not ready, **nothing** is copied.
# 2. Copies each staging table to `LH_Gold.dbo`. Dimensions and full runs replace the table; a scoped run replaces only its rows of a fact.
# 3. Writes one row per table to `WH_Config.log.gold_run`: **Succeeded** with the Gold row count, or **Failed** with the error.
# 
# **Inputs** (set by `PL_Gold_Load`): the same `run_id` as `NB_Gold_Table`, and `windows`, the fact windows it staged (its exit value).


# PARAMETERS CELL ********************

run_id = ""      # required: the same run id as the build
windows = ""     # the fact windows the build staged (its exit value): "" = full load, "[]" = no fact changed

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Checks the inputs, turns the windows into one SQL condition and reads the control rows (the same code as in `NB_Gold_Table`).


# CELL ********************

NOTEBOOK = "NB_Gold_Publish"
LOAD_MODE = None  # only the build logs the load mode
import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

start_time = time.time()
if not run_id:
    raise ValueError("run_id is required: publish only copies what the same run has staged")
safe_run_id = run_id.replace("'", "''")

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


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def log_row(control_row, status, staging_rows=None, gold_rows=None, error=None):
    return {"run_id": run_id, "target_table": control_row["target_table"], "object_type": control_row["object_type"].upper(),
            "status": status, "stg_rows": staging_rows, "gold_rows": gold_rows,
            "error": None if error is None else error[:4000], "log_ts": utc_now(), "load_mode": LOAD_MODE}


control_rows = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
                .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]
view_rows = [row for row in control_rows if row["object_type"].upper() == "VIEW"]
table_rows = [row for row in control_rows if row["object_type"].upper() != "VIEW"]
scope_sql = scope_of(windows)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Check and copy one table
# `check_staging` tells whether a staging table can be published: every row carries this run's id and, for a scoped run, lies inside the scope. A scoped run also needs the same columns as the Gold table, because it adds rows to it: after a column change, run a full load first.
# 
# `publish_table` copies the staging table to `LH_Gold.dbo.<table>`. Dimensions are replaced completely. Facts are replaced completely after a full build; otherwise only the rows of the windows are replaced, in one commit (`replaceWhere`), and a fact is left alone when no window changed. It does not raise: it returns its log row, Succeeded or Failed with the error.


# CELL ********************

def check_staging(control_row):
    """None when the staging table can be published, else the reason why not."""
    staging_table = f"LH_Gold.stg.stg_{control_row['target_table']}"
    gold_table = f"LH_Gold.dbo.{control_row['target_table']}"
    scoped_fact = control_row["object_type"].upper() == "FACT" and scope_sql
    try:
        staged = spark.read.table(staging_table)
        if staged.where(f"_stg_run_id <> '{safe_run_id}'").count() > 0:
            return f"{staging_table} holds rows of another run: build again"
        if scoped_fact and staged.where(f"NOT ({scope_sql})").count() > 0:
            return f"{staging_table} has rows outside the scope of this run"
        if scoped_fact and spark.catalog.tableExists(gold_table):
            new_columns = sorted(c.lower() for c in staged.columns if c != "_stg_run_id")
            if new_columns != sorted(c.lower() for c in spark.read.table(gold_table).columns):
                return f"{staging_table} has other columns than {gold_table}: run a full load (no scope) after a column change"
    except Exception as e:
        return f"{staging_table} cannot be read: {str(e)[:300]}"


def publish_table(control_row):
    table_name = control_row["target_table"]
    table_type = control_row["object_type"].upper()  # DIM or FACT
    staging_table = f"LH_Gold.stg.stg_{table_name}"
    gold_table = f"LH_Gold.dbo.{table_name}"
    try:
        staged = spark.read.table(staging_table)
        staging_rows = staged.count()
        staged = staged.drop("_stg_run_id")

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

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Check all tables, then copy them (the loop)
# Only if every table has a `Staged` row for this run in `log.gold_run` (a table whose build failed, or one added after the build, stops the publish) and every staging table passes `check_staging`. Until then nothing is copied to Gold. Then 8 tables at a time.


# CELL ********************

staged_tables = {row["target_table"] for row in spark.read.synapsesql("WH_Config.log.gold_run")
                 .where(f"run_id = '{safe_run_id}' AND status = 'Staged'").collect()}
not_staged = [row["target_table"] for row in table_rows if row["target_table"] not in staged_tables]
if not_staged:
    raise Exception("Nothing was staged in this run for: " + ", ".join(not_staged) + ". Run NB_Gold_Table first.")

problems = {row["target_table"]: check_staging(row) for row in table_rows}
if any(problems.values()):  # one table is not ready: copy nothing
    log_rows = [log_row(row, "Failed", error=problems[row["target_table"]]) for row in table_rows if problems[row["target_table"]]]
else:
    with ThreadPoolExecutor(8) as pool:
        log_rows = list(pool.map(publish_table, table_rows))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the log and finish
# Adds the log rows to `WH_Config.log.gold_run` in one write, then fails the notebook if any table failed, so the pipeline run shows the failure and the next activity does not start.


# CELL ********************

LOG_COLUMNS = ("run_id string, target_table string, object_type string, status string, "
               "stg_rows bigint, gold_rows bigint, error string, log_ts timestamp, load_mode string")
spark.createDataFrame(log_rows, LOG_COLUMNS).write.mode("append").synapsesql("WH_Config.log.gold_run")

failed = [row for row in log_rows if row["status"] == "Failed"]
if failed:
    raise Exception(f"{NOTEBOOK}: {len(failed)} table(s) failed: "
                    + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

result = {"notebook": NOTEBOOK, "tables": len(log_rows), "seconds": round(time.time() - start_time), "windows": windows}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
