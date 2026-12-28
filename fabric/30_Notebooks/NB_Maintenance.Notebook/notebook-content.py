# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "da75171a-904f-4b2f-aadc-7e9219bf20ac",
# META       "default_lakehouse_name": "LH_Bronze",
# META       "default_lakehouse_workspace_id": "c2ff2037-e9eb-4e7f-8bb8-25c7fc8a8dd7",
# META       "known_lakehouses": [
# META         {
# META           "id": "da75171a-904f-4b2f-aadc-7e9219bf20ac"
# META         },
# META         {
# META           "id": "067259ef-9550-4dbe-8cdb-623b2de2c17c"
# META         },
# META         {
# META           "id": "67ff197e-c1eb-4237-a6a3-39cf0f86af32"
# META         }
# META       ]
# META     }
# META   }
# META }

# PARAMETERS CELL ********************

lakehouse_name = "LH_Bronze"
table_name = "dbo.bronze_raw"
do_optimize = True
do_vacuum = True
retain_hours = 168
retention_days = ""
date_column = ""
zorder_by = ""

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

# Table maintenance: compacts small files and removes old ones
import json, time

start = time.time()
full_name = f"{lakehouse_name}.{table_name}"

def is_on(v):
    return str(v).strip().lower() in ("true", "1")
    
def num_files():
    return int(spark.sql(
        f"SELECT COUNT(DISTINCT _metadata.file_path) AS n FROM {full_name}"
    ).collect()[0]["n"])

files_before = num_files()
rows_deleted = 0

# 1. Retention: delete rows older than N days (never fewer than 7)
days_txt = str(retention_days).strip().lower()
if days_txt not in ("", "none", "null", "0"):
    days = int(float(days_txt))
    if days < 7:
        raise ValueError(f"Retention of {days} days refused: minimum is 7 days")
    if not str(date_column).strip():
        raise ValueError("retention_days is set but date_column is empty")
    before = spark.table(full_name).count()
    spark.sql(f"DELETE FROM {full_name} WHERE {date_column} < current_timestamp() - INTERVAL {days} DAYS")
    rows_deleted = before - spark.table(full_name).count()

# 2. OPTIMIZE (with ZORDER when configured)
if is_on(do_optimize):
    z = str(zorder_by).strip()
    if z and z.lower() not in ("none", "null"):
        spark.sql(f"OPTIMIZE {full_name} ZORDER BY ({z})")
    else:
        spark.sql(f"OPTIMIZE {full_name}")

# 3. VACUUM (never below 7 days)
if is_on(do_vacuum):
    hours = max(int(float(retain_hours)), 168)
    spark.sql(f"VACUUM {full_name} RETAIN {hours} HOURS")

result = {
    "rows_deleted": rows_deleted,
    "files_before": files_before,
    "files_after": num_files(),
    "duration_sec": int(time.time() - start)
}
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
