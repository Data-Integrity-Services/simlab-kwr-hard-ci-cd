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

# # NB_Gold_Seed_Common
# Helper code shared by `NB_Gold_Seed_Dims` and `NB_Gold_Seed_Facts` (they load it with `%run`). Nothing runs here by itself.
# 
# **What is in it**
# - `endpoint()`: finds the SQL address of `WH_Config` in the current workspace, so the same notebook works in DEV, TEST and PROD.
# - `register_views()`: loads the portfolios, the reporting books, the exclusion list and the manager changes as the temp views `cfg_portfolio`, `cfg_portfolio_book`, `cfg_property_exclusion` and `cfg_property_manager`, and builds `property_scope` from its saved row. The builder SQL uses them. Only needed for `preview=True`.
# - `seed_gold_table(...)`: saves one builder into `config.gold_control` by calling the procedure `config.usp_gold_control_upsert` (insert, or update when the table already exists). With `preview=True` it shows 20 rows of the SQL result and saves nothing.


# CELL ********************

import json
import sempy.fabric as fabric
import com.microsoft.spark.fabric  # enables spark.read.synapsesql

DB = "WH_Config"

# config tables that change what Gold shows; an empty view while the table does not exist yet
CONFIG_VIEWS = [
    ("property_exclusion", "cfg_property_exclusion", "portfolio_id string, property_id bigint, property_code string"),
    ("property_manager", "cfg_property_manager",
     "kw_property_code string, portfolio_id string, property_id bigint, valid_from_month date, valid_to_month date"),
]


def endpoint():
    ws = notebookutils.runtime.context["currentWorkspaceId"]
    items = fabric.FabricRestClient().get(f"v1/workspaces/{ws}/warehouses").json()["value"]
    return next(w for w in items if w["displayName"] == DB)["properties"]["connectionString"]


def register_views():
    spark.read.synapsesql(f"{DB}.config.portfolio") \
        .where("CAST(enabled AS INT) = 1 AND database_id IS NOT NULL") \
        .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(portfolio_name AS STRING) AS portfolio_name",
                    "CAST(database_id AS BIGINT) AS database_id") \
        .createOrReplaceTempView("cfg_portfolio")
    spark.read.synapsesql(f"{DB}.config.portfolio_book") \
        .selectExpr("CAST(portfolio_id AS STRING) AS portfolio_id", "CAST(amount_type AS STRING) AS amount_type",
                    "CAST(book AS STRING) AS book") \
        .createOrReplaceTempView("cfg_portfolio_book")
    for table, view, columns in CONFIG_VIEWS:
        if spark.catalog.tableExists(f"LH_Gold.cfg.{table}"):
            spark.table(f"LH_Gold.cfg.{table}").createOrReplaceTempView(view)
        else:
            spark.createDataFrame([], columns).createOrReplaceTempView(view)
    scope = spark.read.synapsesql(f"{DB}.config.gold_control").where("target_table = 'property_scope'").collect()
    if scope:
        spark.sql(scope[0]["builder_sql"]).createOrReplaceTempView("property_scope")


def seed_gold_table(target_table, object_type, build_level, business_key, source_tables, grain, builder_sql,
                    load_enabled=True, preview=False):
    if preview:
        register_views()
        display(spark.sql(builder_sql).limit(20))
        return
    jvm = spark._sc._gateway.jvm
    props = jvm.java.util.Properties()
    props.setProperty("accessToken", notebookutils.credentials.getToken("https://database.windows.net/"))
    con = jvm.java.sql.DriverManager.getConnection(f"jdbc:sqlserver://{endpoint()}:1433;database={DB};encrypt=true", props)
    try:
        st = con.prepareCall("{call config.usp_gold_control_upsert(?, ?, ?, ?, ?, ?, ?, ?)}")
        vals = [target_table, object_type, build_level, business_key, source_tables, grain, builder_sql, load_enabled]
        for i, v in enumerate(vals, 1):
            if isinstance(v, bool):
                st.setBoolean(i, v)
            elif isinstance(v, int):
                st.setInt(i, v)
            else:
                st.setString(i, v)
        st.execute()
    finally:
        con.close()
    print(f"seeded {target_table} ({object_type}, level {build_level}, key {business_key})")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
