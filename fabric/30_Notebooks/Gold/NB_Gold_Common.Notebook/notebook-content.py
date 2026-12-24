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

# # NB_Gold_Common
# Helper code shared by `NB_Gold_Build`, `NB_Gold_Check` and `NB_Gold_Publish` (they load it with `%run`). Nothing is built, checked or published here.
# 
# It reads the control table `WH_Config.config.gold_control` and has the helpers for the windows, the parallel runs and the log.

# CELL ********************

import com.microsoft.spark.fabric  # lets Spark read and write the WH_Config tables
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

start_time = time.time()
if not run_id:
    raise ValueError("run_id is required")

spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.dbo")  # final Gold tables
spark.sql("CREATE SCHEMA IF NOT EXISTS LH_Gold.stg")  # staging tables

# the control table: one row per table, with its SQL
control = [row.asDict() for row in spark.read.synapsesql("WH_Config.config.gold_control")
           .where("CAST(load_enabled AS INT) = 1").orderBy("build_level", "target_table").collect()]
for t in control:
    t["type"] = t["object_type"].upper()  # VIEW, DIM or FACT
    t["staging"] = f"LH_Gold.stg.stg_{t['target_table']}"
    t["gold"] = f"LH_Gold.dbo.{t['target_table']}"
views = [t for t in control if t["type"] == "VIEW"]
tables = [t for t in control if t["type"] != "VIEW"]


def config_view(table, columns, where="TRUE", optional=False):
    """The WH_Config table (through its LH_Gold.cfg shortcut) as the temp view cfg_<table>. An optional table may not exist yet: empty view."""
    if optional and not spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
        df = spark.createDataFrame([], columns)
    else:
        names_types = [c.split() for c in columns.split(", ")]
        df = spark.table(f"LH_Gold.cfg.{table}").where(where).selectExpr(*[f"CAST({n} AS {t}) AS {n}" for n, t in names_types])
    df.createOrReplaceTempView(f"cfg_{table}")


def load_config():
    """The config tables that the builder SQL and the rules read. Returns the portfolios: {"A": 8, ...}"""
    config_view("portfolio", "portfolio_id string, portfolio_name string, database_id bigint",
                where="CAST(enabled AS INT) = 1 AND database_id IS NOT NULL")
    config_view("portfolio_book", "portfolio_id string, amount_type string, book string")
    config_view("property_exclusion", "portfolio_id string, property_id bigint, property_code string", optional=True)  # BR-14
    config_view("property_manager", "kw_property_code string, portfolio_id string, property_id bigint, "
                "valid_from_month date, valid_to_month date", optional=True)  # BR-20
    return {row["portfolio_id"]: int(row["database_id"]) for row in spark.table("cfg_portfolio").collect()}


def scope_of(windows, month_column, portfolio_condition):
    """The windows (JSON) as one SQL condition: "" = all rows (full load), FALSE = nothing changed."""
    def month_start(text):
        return datetime.strptime(text.strip(), "%Y-%m-%d").strftime("%Y-%m-01")

    if not windows.strip():
        return ""
    conditions = []
    for w in json.loads(windows):
        parts = [portfolio_condition(int(w["portfolio"]))] if w.get("portfolio") else []
        parts += [f"{month_column} >= DATE '{month_start(w['from_month'])}'"] if w.get("from_month") else []
        parts += [f"{month_column} <= DATE '{month_start(w['to_month'])}'"] if w.get("to_month") else []
        conditions.append("(" + (" AND ".join(parts) or "TRUE") + ")")
    return " OR ".join(conditions) or "FALSE"


def gold_scope_of(windows):
    return scope_of(windows, "MonthDate", lambda number: f"PortfolioKey = {number}")


def run_tables(work, rows):
    """Runs work(t) for every table, 8 at a time, and returns the log rows. An error becomes a Failed row, so the other tables still finish."""
    def run_one(t):
        try:
            result = work(t)
        except Exception as e:
            result = {"status": "Failed", "error": str(e)[:4000]}
        return {"run_id": run_id, "target_table": t["target_table"], "object_type": t["type"], "stg_rows": None, "gold_rows": None, "error": None,
                "load_mode": load_mode, "log_ts": utc_now(), **result}

    with ThreadPoolExecutor(8) as pool:
        return list(pool.map(run_one, rows))


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def write_log(log_rows, problem):
    """Adds the log rows to log.gold_run, then stops the notebook if a table failed."""
    spark.createDataFrame(log_rows, "run_id string, target_table string, object_type string, status string, stg_rows bigint, "
                          "gold_rows bigint, error string, log_ts timestamp, load_mode string").write.mode("append").synapsesql("WH_Config.log.gold_run")
    failed = [row for row in log_rows if row["status"] == "Failed"]
    if failed:
        raise Exception(f"Gold: {len(failed)} table(s) {problem}: " + "; ".join(f"{row['target_table']}: {row['error'][:200]}" for row in failed))
