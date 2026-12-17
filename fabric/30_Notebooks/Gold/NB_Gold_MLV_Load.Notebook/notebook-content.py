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

# # NB_Gold_MLV_Load
# Builds Gold as **materialized lake views** in `LH_Gold.mlv`, one view per enabled row of `WH_Config.config.gold_control`, from the same builder SQL as `NB_Gold_Table`. A second way to build Gold, for testing next to `PL_Gold_Load` (DR-14). It never writes to `LH_Gold.dbo`.
# 
# 1. The config the builders read (portfolios, books, exclusion list, manager changes) becomes four small views `cfg_*` over the `LH_Gold.cfg` shortcuts.
# 2. Then one view per control row, in `build_level` order (`property_scope` first, the others read it). In the builder SQL the names of the config and `property_scope` are pointed at those views.
# 3. A new row, or a row whose builder SQL changed, is (re)created. Every other view is refreshed: Fabric skips it when its sources did not change, else rebuilds it.
# 4. Writes one row per view to `WH_Config.log.gold_run` (`load_mode` = mlv): Created or Refreshed with the row count, or Failed with the error.


# PARAMETERS CELL ********************

run_id = ""   # the pipeline run id (empty = a manual run)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 1: Settings
# Reads the control rows and lists the views the builders read: the four config views and the VIEW rows (`property_scope`).


# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import hashlib
import json
import re
import time
from datetime import datetime, timezone


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


start_time = time.time()
run_id = run_id or "manual-" + utc_now().strftime("%Y%m%d%H%M%S")
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.mlv")


def cfg_sql(table, columns):
    """A WH_Config table through its LH_Gold.cfg shortcut; no rows while the table does not exist yet."""
    if spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
        return f"SELECT * FROM LH_Gold.cfg.{table}"
    return "SELECT " + ", ".join(f"CAST(NULL AS {t}) AS {c}" for c, t in columns) + " FROM LH_Gold.cfg.portfolio WHERE 1 = 0"


# the config the builder SQL reads (temp views in NB_Gold_Table), as views
CONFIG_VIEWS = {
    "cfg_portfolio": "SELECT CAST(portfolio_id AS STRING) AS portfolio_id, CAST(portfolio_name AS STRING) AS portfolio_name, "
                     "CAST(database_id AS BIGINT) AS database_id FROM LH_Gold.cfg.portfolio WHERE CAST(enabled AS INT) = 1 AND database_id IS NOT NULL",
    "cfg_portfolio_book": "SELECT CAST(portfolio_id AS STRING) AS portfolio_id, CAST(amount_type AS STRING) AS amount_type, "
                          "CAST(book AS STRING) AS book FROM LH_Gold.cfg.portfolio_book",
    "cfg_property_exclusion": cfg_sql("property_exclusion", [("portfolio_id", "STRING"), ("property_id", "BIGINT"), ("property_code", "STRING")]),
    "cfg_property_manager": cfg_sql("property_manager", [("kw_property_code", "STRING"), ("portfolio_id", "STRING"), ("property_id", "BIGINT"),
                                                         ("valid_from_month", "DATE"), ("valid_to_month", "DATE")]),
}

control_rows = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
                .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]
READ_AS_VIEWS = list(CONFIG_VIEWS) + [row["target_table"] for row in control_rows if row["object_type"].upper() == "VIEW"]


def as_view_sql(builder_sql):
    """The builder SQL, reading the views in LH_Gold.mlv instead of temp views."""
    for name in READ_AS_VIEWS:
        builder_sql = re.sub(rf"\b{name}\b", f"LH_Gold.mlv.{name.lower()}", builder_sql)
    return builder_sql

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 2: Create or refresh one view
# `load_view` keeps a hash of the view's SQL in the table property `builder_hash`. Same hash: `REFRESH` (Fabric decides: nothing changed, incremental or full). Other hash or no view yet: `CREATE OR REPLACE`. It does not raise: it returns its log row.


# CELL ********************

def log_row(name, kind, status, rows=None, error=None):
    return {"run_id": run_id, "target_table": name, "object_type": kind, "status": status, "stg_rows": None, "gold_rows": rows,
            "error": None if error is None else error[:4000], "log_ts": utc_now(), "load_mode": "mlv"}


def view_hash(view):
    try:
        return next((r["value"] for r in spark.sql(f"SHOW TBLPROPERTIES {view}").collect() if r["key"] == "builder_hash"), None)
    except Exception:
        return None  # no view yet


def load_view(name, kind, sql):
    view = f"LH_Gold.mlv.{name.lower()}"
    new_hash = hashlib.sha256(sql.encode("utf-8")).hexdigest()[:16]
    try:
        if view_hash(view) == new_hash:
            spark.sql(f"REFRESH MATERIALIZED LAKE VIEW {view}")
            status = "Refreshed"
        else:
            spark.sql(f"CREATE OR REPLACE MATERIALIZED LAKE VIEW {view} TBLPROPERTIES ('builder_hash' = '{new_hash}') AS\n{sql}")
            status = "Created"
        return log_row(name, kind, status, spark.read.table(view).count())
    except Exception as e:
        return log_row(name, kind, "Failed", error=str(e))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 3: All views, in order
# The config views first, then the control rows by `build_level`. One after another, because a view can read the one before it.


# CELL ********************

log_rows = [load_view(name, "CONFIG", sql) for name, sql in CONFIG_VIEWS.items()]
log_rows += [load_view(row["target_table"], row["object_type"].upper(), as_view_sql(row["builder_sql"])) for row in control_rows]
for row in log_rows:
    print(f"{row['target_table']:<24} {row['status']:<10} {row['gold_rows'] or ''}")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## Step 4: Write the log and finish
# Adds the log rows to `WH_Config.log.gold_run` and fails the notebook if a view failed.


# CELL ********************

LOG_COLUMNS = ("run_id string, target_table string, object_type string, status string, "
               "stg_rows bigint, gold_rows bigint, error string, log_ts timestamp, load_mode string")
spark.createDataFrame(log_rows, LOG_COLUMNS).write.mode("append").synapsesql("WH_Config.log.gold_run")

failed = [row for row in log_rows if row["status"] == "Failed"]
if failed:
    raise Exception(f"NB_Gold_MLV_Load: {len(failed)} view(s) failed: " + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))
result = {"notebook": "NB_Gold_MLV_Load", "views": len(log_rows), "seconds": round(time.time() - start_time)}
print(json.dumps(result))
notebookutils.notebook.exit(json.dumps(result))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
