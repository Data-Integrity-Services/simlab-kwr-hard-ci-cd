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
# Copies the checked staging tables to `LH_Gold.dbo`.
# 
# A dimension, or a fact in a full load, is replaced completely. In a partial load, only the rows of the windows are replaced, in one commit (`replaceWhere`).
# 
# A partial load needs the same columns in staging and Gold. If one table differs, **nothing** is published: run a full load after a column change.
# 
# Log: `WH_Config.log.gold_run`, one row per table. The pipeline then calls the stored procedures (refresh time, incidents, data trust).

# PARAMETERS CELL ********************

run_id = ""                 # required: the pipeline run id
load_mode = "incremental"   # from NB_Gold_Build
windows = ""                # from NB_Gold_Build

# CELL ********************

%run NB_Gold_Common

# CELL ********************

gold_scope = gold_scope_of(windows)


def is_partial(t):
    return t["type"] == "FACT" and gold_scope and spark.catalog.tableExists(t["gold"])


def other_columns(t):
    staging, gold = ({c.lower() for c in spark.read.table(t[place]).columns} for place in ("staging", "gold"))
    return staging != gold


def refuse(t):
    raise ValueError(f"{t['staging']} has other columns than {t['gold']}: run a full load (load_mode full) after a column change")


def publish(t):
    staged = spark.read.table(t["staging"])
    writer = staged.write.format("delta").mode("overwrite")
    if not is_partial(t):
        writer.option("overwriteSchema", "true").saveAsTable(t["gold"])
    elif gold_scope != "FALSE":  # FALSE: nothing changed, leave the fact alone
        writer.option("replaceWhere", gold_scope).saveAsTable(t["gold"])

    grain = (t["grain"] or "").replace("\\", "\\\\").replace("'", "\\'")
    spark.sql(f"COMMENT ON TABLE {t['gold']} IS '{grain}'")  # what one row means
    return {"status": "Succeeded", "stg_rows": staged.count(), "gold_rows": spark.read.table(t["gold"]).count()}


# one fact with other columns stops everything
not_ready = [t for t in tables if is_partial(t) and other_columns(t)]
write_log(run_tables(refuse, not_ready) if not_ready else run_tables(publish, tables), "failed to publish")

notebookutils.notebook.exit(json.dumps({"tables": len(tables), "load_mode": load_mode, "seconds": round(time.time() - start_time)}))
