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
# Builds one Gold table in `LH_Gold.dbo` from the `control_json` row (one `config.gold_control` row), through `LH_Gold.stg.stg_<table>`, and writes its own row to `WH_Config.log.gold_run` (Succeeded, or Failed with the error, then the notebook fails).

# PARAMETERS CELL ********************

control_json = "{}"  # one config.gold_control row as JSON
run_id = ""
portfolios = ""      # comma-separated database_ids, empty = all
from_month = ""      # yyyy-MM-dd, empty = all
to_month = ""        # yyyy-MM-dd, empty = all


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import com.microsoft.spark.fabric
import json
import time
from functools import reduce
from operator import and_
from datetime import datetime, timezone
from delta.tables import DeltaTable
from pyspark.sql import functions as F

t0 = time.time()

# config tables from WH_Config, read through the read-only shortcuts in LH_Gold.cfg
spark.table("LH_Gold.cfg.portfolio") \
    .where("CAST(enabled AS INT) = 1 AND database_id IS NOT NULL") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(portfolio_name AS STRING) AS portfolio_name",
                "CAST(database_id AS BIGINT) AS database_id") \
    .createOrReplaceTempView("cfg_portfolio")
spark.table("LH_Gold.cfg.portfolio_book") \
    .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(amount_type AS STRING) AS amount_type",
                "CAST(book AS STRING) AS book") \
    .createOrReplaceTempView("cfg_portfolio_book")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")

row = json.loads(control_json)
tbl = row["target_table"]
obj_type = row["object_type"].upper()
stg_table = f"LH_Gold.stg.stg_{tbl}"
gold_table = f"LH_Gold.dbo.{tbl}"

def log(status, stg_rows=None, gold_rows=None, error=None):
    spark.createDataFrame(
        [(run_id, tbl, obj_type, status, stg_rows, gold_rows, error[:4000] if error else None, datetime.now(timezone.utc).replace(tzinfo=None))],
        "run_id string, target_table string, object_type string, status string, stg_rows bigint, gold_rows bigint, error string, log_ts timestamp",
    ).write.mode("append").synapsesql("WH_Config.log.gold_run")

try:
    preds = []
    portfolio_ids = [int(x.strip()) for x in portfolios.split(",") if x.strip()]
    if portfolio_ids:
        preds.append(F.col("PortfolioKey").isin(portfolio_ids))
    if from_month.strip():
        preds.append(F.col("MonthDate") >= F.trunc(F.lit(from_month.strip()).cast("date"), "month"))
    if to_month.strip():
        preds.append(F.col("MonthDate") <= F.trunc(F.lit(to_month.strip()).cast("date"), "month"))
    scope = reduce(and_, preds) if preds else None

    df = spark.sql(row["builder_sql"])
    if obj_type == "FACT" and scope is not None:
        df = df.where(scope)
    df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(stg_table)
    stg_df = spark.read.table(stg_table)
    stg_rows = stg_df.count()

    if obj_type == "DIM" or scope is None or not spark.catalog.tableExists(gold_table):
        stg_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(gold_table)
    else:
        DeltaTable.forName(spark, gold_table).delete(scope)
        stg_df.write.format("delta").mode("append").saveAsTable(gold_table)

    grain_escaped = (row.get("grain") or "").replace("\\", "\\\\").replace("'", "\\'")
    spark.sql(f"COMMENT ON TABLE {gold_table} IS '{grain_escaped}'")
    gold_rows = spark.read.table(gold_table).count()
except Exception as e:
    log("Failed", error=str(e))
    raise

log("Succeeded", stg_rows, gold_rows)
out = {"target_table": tbl, "stg_rows": stg_rows, "gold_rows": gold_rows, "seconds": round(time.time() - t0)}
print(json.dumps(out))
notebookutils.notebook.exit(json.dumps(out))


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

for t in ["factfinancial","factunitoccupancy","factleaseactivity","factarrears"]:
    print(t, "→", spark.sql(f"DESCRIBE DETAIL LH_Gold.dbo.{t}").select("description").first()[0])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
