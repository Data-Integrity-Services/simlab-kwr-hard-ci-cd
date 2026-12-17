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
# META       "default_lakehouse_workspace_id": "c2ff2037-e9eb-4e7f-8bb8-25c7fc8a8dd7",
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
# Builds every Gold table into a **staging** table. Nothing is written to Gold here.
# 
# 1. Reads the enabled rows of `WH_Config.config.gold_control` (one row per table: its SQL, type and key).
# 2. First builds the view `property_scope` (the exclusion list, BR-14, and the manager change, BR-20, which every builder reads). Then builds every table, 8 at a time. Each result goes to `LH_Gold.stg.stg_<table>`, with this run's id in the column `_stg_run_id`.
# 3. Writes one row per table to `WH_Config.log.gold_run`: **Staged** with the row count, or **Failed** with the error.
# 
# Next in `PL_Gold_Load`: `NB_DQ_Checks` checks the staged tables, then `NB_Gold_Publish` copies them to Gold.
# 
# **Inputs** (set by `PL_Gold_Load`): `run_id` (required), and `portfolios`, `from_month`, `to_month` to rebuild only part of the facts. Empty means everything. `NB_Gold_Publish` must get the same values.


# PARAMETERS CELL ********************

run_id = ""          # required: the pipeline run id (publish only copies what this run staged)
portfolios = ""      # comma-separated portfolio numbers (database ids), empty = all
from_month = ""      # yyyy-MM-dd, empty = from the first month
to_month = ""        # yyyy-MM-dd, empty = up to the last month

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Checks the inputs, turns the scope into one SQL condition and reads the control rows. Then loads the config the builder SQL reads: portfolios, reporting books, the exclusion list (BR-14) and the manager changes (BR-20).


# CELL ********************

NOTEBOOK = "NB_Gold_Table"
import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from delta.tables import DeltaTable

start_time = time.time()
if not run_id:
    raise ValueError("run_id is required: publish only copies what the same run has staged")
safe_run_id = run_id.replace("'", "''")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")  # final Gold tables
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")  # staging tables


def month_start(text):
    return datetime.strptime(text.strip(), "%Y-%m-%d").strftime("%Y-%m-01")


# scope_sql: when portfolios / from_month / to_month are set, only those fact rows are built and replaced
conditions = []
portfolio_ids = [int(x.strip()) for x in portfolios.split(",") if x.strip()]
if portfolio_ids:
    conditions.append(f"PortfolioKey IN ({', '.join(str(i) for i in portfolio_ids)})")
if from_month.strip():
    conditions.append(f"MonthDate >= DATE '{month_start(from_month)}'")
if to_month.strip():
    conditions.append(f"MonthDate <= DATE '{month_start(to_month)}'")
scope_sql = " AND ".join(conditions)  # empty = no scope


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def log_row(control_row, status, staging_rows=None, gold_rows=None, error=None):
    return {"run_id": run_id, "target_table": control_row["target_table"], "object_type": control_row["object_type"].upper(),
            "status": status, "stg_rows": staging_rows, "gold_rows": gold_rows,
            "error": None if error is None else error[:4000], "log_ts": utc_now()}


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

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Build one table
# `build_table` runs the builder SQL of one control row and writes the result to its staging table `LH_Gold.stg.stg_<table>`, with the run id in the column `_stg_run_id`. A scoped run keeps only the fact rows of its scope. A VIEW row (`property_scope`) is staged too, and then read from its staging table as a temporary view by the builders.
# 
# It does not raise: it returns its log row, Staged or Failed with the error.


# CELL ********************

def build_table(control_row):
    table_name = control_row["target_table"]
    table_type = control_row["object_type"].upper()  # VIEW, DIM or FACT
    staging_table = f"LH_Gold.stg.stg_{table_name}"
    try:
        df = spark.sql(control_row["builder_sql"])
        if table_type == "FACT" and scope_sql:
            df = df.where(scope_sql)
        df.selectExpr("*", f"'{safe_run_id}' AS _stg_run_id") \
            .write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(staging_table)
        staged = spark.read.table(staging_table)
        if table_type == "VIEW":  # the builders read the staged view
            staged.drop("_stg_run_id").createOrReplaceTempView(table_name)
        return log_row(control_row, "Staged", staged.count())
    except Exception as e:
        return log_row(control_row, "Failed", error=str(e))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Build all tables (the loop)
# The views first (`build_level` 0), because the builders read them; if a view fails, no table is built. Then dimensions and facts, 8 at a time. The tables do not depend on each other: every builder reads only Silver, the config and `property_scope`.


# CELL ********************

log_rows = [build_table(row) for row in view_rows]
if all(row["status"] == "Staged" for row in log_rows):
    with ThreadPoolExecutor(8) as pool:
        log_rows += list(pool.map(build_table, table_rows))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the log and finish
# Adds the log rows to `WH_Config.log.gold_run` in one write, then fails the notebook if any table failed, so the pipeline run shows the failure and the next activity does not start.
# 
# A table with a `Staged` row and no `Succeeded` row for the run was built but not published.


# CELL ********************

LOG_COLUMNS = ("run_id string, target_table string, object_type string, status string, "
               "stg_rows bigint, gold_rows bigint, error string, log_ts timestamp")
spark.createDataFrame(log_rows, LOG_COLUMNS).write.mode("append").synapsesql("WH_Config.log.gold_run")

failed = [row for row in log_rows if row["status"] == "Failed"]
if failed:
    raise Exception(f"{NOTEBOOK}: {len(failed)} table(s) failed: "
                    + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

result = {"notebook": NOTEBOOK, "tables": len(log_rows), "seconds": round(time.time() - start_time)}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
