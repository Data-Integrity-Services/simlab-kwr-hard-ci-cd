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
# Builds the whole Gold layer in one run.
# 
# **What it does**
# 1. Reads the list of Gold tables from `WH_Config.config.gold_control` (one row per table: its SQL, type and key).
# 2. Builds every enabled table in one loop, 8 at a time, dimensions first. Each table is built in a staging table (`LH_Gold.stg`), then copied to `LH_Gold.dbo`.
# 3. Writes one row per table to `WH_Config.log.gold_run`: Succeeded with the row counts, or Failed with the error.
# 4. If any table failed, the notebook fails at the end. A failed table does not stop the other tables.
# 
# **Inputs** (all optional, set by `PL_Gold_Load`): `run_id`, and `portfolios`, `from_month`, `to_month` to rebuild only part of the facts. Empty means everything.


# PARAMETERS CELL ********************

run_id = ""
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
# Loads the helper tables the builder SQL needs (portfolios and reporting books), makes sure the `dbo` and `stg` schemas exist, and turns the inputs into one filter for the facts.


# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import reduce
from operator import and_
from delta.tables import DeltaTable
from pyspark.sql import functions as F

start_time = time.time()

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

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")  # final Gold tables
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")  # staging copies

# scope_filter: when portfolios / from_month / to_month are set, facts are rebuilt only for those rows
conditions = []
portfolio_ids = [int(x.strip()) for x in portfolios.split(",") if x.strip()]
if portfolio_ids:
    conditions.append(F.col("PortfolioKey").isin(portfolio_ids))
if from_month.strip():
    conditions.append(F.col("MonthDate") >= F.trunc(F.lit(from_month.strip()).cast("date"), "month"))
if to_month.strip():
    conditions.append(F.col("MonthDate") <= F.trunc(F.lit(to_month.strip()).cast("date"), "month"))
scope_filter = reduce(and_, conditions) if conditions else None

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Build one table
# `build_table` takes one row of `config.gold_control` and builds that table: run its SQL into staging, copy staging to Gold, set the table comment. It never raises: it returns the log row, either Succeeded or Failed with the error.
# 
# Dimensions are always replaced completely. Facts are replaced completely too, unless a scope is set: then only the rows of that portfolio and those months are deleted and added again.


# CELL ********************

def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def build_table(control_row):
    table_name = control_row["target_table"]
    table_type = control_row["object_type"].upper()  # DIM or FACT
    staging_table = f"LH_Gold.stg.stg_{table_name}"
    gold_table = f"LH_Gold.dbo.{table_name}"

    def log_row(status, staging_rows=None, gold_rows=None, error=None):
        return {"run_id": run_id, "target_table": table_name, "object_type": table_type, "status": status,
                "stg_rows": staging_rows, "gold_rows": gold_rows, "error": error, "log_ts": utc_now()}

    try:
        # 1. run the builder SQL and save the result in the staging table
        df = spark.sql(control_row["builder_sql"])
        if table_type == "FACT" and scope_filter is not None:
            df = df.where(scope_filter)
        df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(staging_table)
        staging_df = spark.read.table(staging_table)
        staging_rows = staging_df.count()

        # 2. copy staging to the Gold table: replace everything, or only the scoped rows of a fact
        if table_type == "DIM" or scope_filter is None or not spark.catalog.tableExists(gold_table):
            staging_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(gold_table)
        else:
            DeltaTable.forName(spark, gold_table).delete(scope_filter)
            staging_df.write.format("delta").mode("append").saveAsTable(gold_table)

        # 3. store the table's grain (what one row means) as the table comment
        grain = (control_row.get("grain") or "").replace("\\", "\\\\").replace("'", "\\'")
        spark.sql(f"COMMENT ON TABLE {gold_table} IS '{grain}'")

        return log_row("Succeeded", staging_rows, spark.read.table(gold_table).count())
    except Exception as e:
        return log_row("Failed", error=str(e)[:4000])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: Build all tables (the loop)
# Reads the enabled rows of `config.gold_control`, dimensions (`build_level` 1) before facts (`build_level` 2), and builds them 8 at a time. The tables do not depend on each other: every builder reads only Silver and the config tables.


# CELL ********************

control_rows = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
                .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]

with ThreadPoolExecutor(8) as pool:
    log_rows = list(pool.map(build_table, control_rows))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the log and finish
# Adds the 12 log rows to `WH_Config.log.gold_run` in one write, then fails the notebook if any table failed, so the pipeline run shows the failure.


# CELL ********************

LOG_COLUMNS = ("run_id string, target_table string, object_type string, status string, "
               "stg_rows bigint, gold_rows bigint, error string, log_ts timestamp")
spark.createDataFrame(log_rows, LOG_COLUMNS).write.mode("append").synapsesql("WH_Config.log.gold_run")

failed = [row for row in log_rows if row["status"] == "Failed"]
if failed:
    raise Exception(f"{len(failed)} of {len(log_rows)} tables failed: "
                    + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))

result = {"tables": len(log_rows), "seconds": round(time.time() - start_time)}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
