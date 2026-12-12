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

# # NB_Silver_Gold
# Builds Gold dimensions and facts in `LH_Gold.dbo` from `LH_Silver.dbo` using `WH_Config.config.gold_control` (via `stg.stg_<table>` staging tables). Dimensions run first (full overwrite); facts run after (scoped delete + append when portfolios or months are provided). Any failed table stops the run before later levels execute.

# PARAMETERS CELL ********************

run_id = ""                 # pipeline run id for traceability
portfolios = ""             # comma-separated database_ids e.g. "8,15"; empty = all
from_month = ""             # yyyy-MM-dd (inclusive month floor); empty = all
to_month = ""               # yyyy-MM-dd (inclusive month ceiling); empty = all
gold_control_json = "[]"    # JSON from Lookup_Gold_Control; "[]" falls back to WH_Config
portfolio_config_json = "[]" # JSON from Lookup_Portfolios; "[]" falls back to WH_Config


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json
import com.microsoft.spark.fabric  # enables spark.read.synapsesql (fallback config read)
from delta.tables import DeltaTable
from pyspark.sql import functions as F
from pyspark.sql.types import StructType, StructField, StringType, LongType

def is_enabled(val):
    return val in (1, True, "1", "true", "True")

if gold_control_json and gold_control_json.strip() not in ("", "[]"):
    controls = json.loads(gold_control_json)
else:
    controls = [r.asDict() for r in spark.read.synapsesql("WH_Config.config.gold_control").collect()]
controls = [c for c in controls if is_enabled(c.get("load_enabled", 0))]
if not controls:
    raise ValueError("No enabled rows found in config.gold_control")

if portfolio_config_json and portfolio_config_json.strip() not in ("", "[]"):
    port_cfg = json.loads(portfolio_config_json)
else:
    port_cfg = [r.asDict() for r in spark.read.synapsesql("WH_Config.config.portfolio").collect()]

# Register cfg_portfolio temp view used by DimPortfolio and fact port_map CTEs
cfg_schema = StructType([
    StructField("portfolio_id", StringType(), True),
    StructField("portfolio_name", StringType(), True),
    StructField("database_id", LongType(), True),
])
cfg_rows = [
    (str(r["portfolio_id"]), str(r["portfolio_name"]), int(r["database_id"]))
    for r in port_cfg
    if r.get("database_id") is not None and is_enabled(r.get("enabled", 1))
]
spark.createDataFrame(cfg_rows, cfg_schema).createOrReplaceTempView("cfg_portfolio")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")

controls.sort(key=lambda r: (0 if r["object_type"].upper() == "DIM" else 1, int(r["build_level"]), r["target_table"]))
dim_levels = [int(r["build_level"]) for r in controls if r["object_type"].upper() == "DIM"]
fact_levels = [int(r["build_level"]) for r in controls if r["object_type"].upper() == "FACT"]
if dim_levels and fact_levels and max(dim_levels) >= min(fact_levels):
    raise ValueError(f"Invalid build_level ordering: max DIM {max(dim_levels)} >= min FACT {min(fact_levels)}")

portfolio_ids = [int(x.strip()) for x in portfolios.split(",") if x.strip()]
from_m = from_month.strip()
to_m = to_month.strip()

results = []
for row in controls:
    tbl = row["target_table"]
    obj_type = row["object_type"].upper()
    level = int(row["build_level"])
    stg_table = f"LH_Gold.stg.stg_{tbl}"
    gold_table = f"LH_Gold.dbo.{tbl}"

    df = spark.sql(row["builder_sql"])
    if obj_type == "FACT":
        if portfolio_ids:
            df = df.where(F.col("PortfolioKey").isin(portfolio_ids))
        if from_m:
            df = df.where(F.col("MonthDate") >= F.trunc(F.lit(from_m).cast("date"), "month"))
        if to_m:
            df = df.where(F.col("MonthDate") <= F.trunc(F.lit(to_m).cast("date"), "month"))

    df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(stg_table)
    stg_df = spark.read.table(stg_table)
    stg_rows = stg_df.count()

    if obj_type == "DIM" or not spark.catalog.tableExists(gold_table) or (not portfolio_ids and not from_m and not to_m):
        stg_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(gold_table)
    else:
        preds = []
        if portfolio_ids:
            preds.append(F.col("PortfolioKey").isin(portfolio_ids))
        if from_m:
            preds.append(F.col("MonthDate") >= F.trunc(F.lit(from_m).cast("date"), "month"))
        if to_m:
            preds.append(F.col("MonthDate") <= F.trunc(F.lit(to_m).cast("date"), "month"))
        cond = preds[0]
        for p in preds[1:]:
            cond = cond & p
        DeltaTable.forName(spark, gold_table).delete(cond)
        stg_df.write.format("delta").mode("append").saveAsTable(gold_table)

    grain_escaped = (row.get("grain") or "").replace("\\", "\\\\").replace("'", "\\'")
    spark.sql(f"COMMENT ON TABLE {gold_table} IS '{grain_escaped}'")
    gold_rows = spark.read.table(gold_table).count()
    results.append({
        "target_table": tbl,
        "object_type": obj_type,
        "build_level": level,
        "stg_rows": stg_rows,
        "gold_rows": gold_rows,
    })

out = {"run_id": run_id, "portfolios": portfolio_ids, "from_month": from_m, "to_month": to_m, "tables": results}
print(json.dumps(out, indent=1))
notebookutils.notebook.exit(json.dumps(out))


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
