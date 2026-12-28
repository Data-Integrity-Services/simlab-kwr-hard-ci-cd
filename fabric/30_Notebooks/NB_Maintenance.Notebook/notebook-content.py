# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "be187932-8da7-4702-8cdb-f910701c5919",
# META       "default_lakehouse_name": "LH_Bronze",
# META       "default_lakehouse_workspace_id": "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60",
# META       "known_lakehouses": [
# META         {
# META           "id": "be187932-8da7-4702-8cdb-f910701c5919"
# META         },
# META         {
# META           "id": "e2a6a0f4-c03c-4889-b95f-b13763b38ec4"
# META         },
# META         {
# META           "id": "6c6a2a86-c72b-47b4-bca7-19898fa9c7e9"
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

#testing for cicd

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
