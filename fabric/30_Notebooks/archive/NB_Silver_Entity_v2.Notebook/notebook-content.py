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
# META         }
# META       ]
# META     }
# META   }
# META }

# PARAMETERS CELL ********************

entity = "{}"            # one row of Lookup_Entities: {"entity", "load_type", "key_columns"}
portfolios = "[]"        # Filter_OK output: [{"portfolio_id", "database_id", "load_mode", "from_date", "to_date", ...}]
run_id = ""              # the Bronze run to load
from_override = ""       # both set = backfill of that range
to_override = ""
target_suffix = "_v2"    # "" when v2 replaces v1
timing_tag = ""          # label of a test run (timing table)
force_fail = ""          # test only: an entity name here fails on purpose

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json, re, time, datetime
from delta.tables import DeltaTable
from pyspark.sql import functions as F

spark.conf.set("spark.sql.ansi.enabled", "false")
started = time.time()
dues = json.loads(portfolios)
backfill = bool(from_override and to_override)
pid, p, raw, win_from, win_to = None, None, None, None, None

def rule(col):
    if col.endswith("Id") or col == "TotalInto":
        return "id"
    if col == "Month" or col.endswith("Date") or col.endswith("Period"):
        return "date"
    if col.endswith(("Amount", "Rent")) or col == "Prepays" or re.match(r"^(\d+ - \d+|Over \d+)$", col):
        return "decimal"
    if re.match(r"^(Is|Has)[A-Z]", col):
        return "bool"
    return "text"

def typed(col):
    v = F.when(F.trim(F.col(f"`{col}`")) != "", F.trim(F.col(f"`{col}`")))
    kind = rule(col)
    if kind == "id":
        n = v.cast("bigint")
        out = F.lit(100000000000 * p) * F.when(n < 0, -1).otherwise(1) + n      # BR-01
    elif kind == "date":
        out = F.when(v.rlike(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$"), F.to_date(v.substr(1, 10), "yyyy-MM-dd"))
    elif kind == "bool":
        out = F.when(F.lower(v) == "true", True).when(F.lower(v) == "false", False)
    elif kind == "decimal":
        out = v.cast("decimal(19,4)")
    else:
        return F.col(f"`{col}`"), None
    return out, (v.isNotNull() & out.isNull())

def parsed(entity_name):
    rows = raw.where(F.col("entity") == entity_name)
    schema = spark.read.option("primitivesAsString", True).json(rows.rdd.map(lambda r: r["row_json"])).schema
    return rows.select(F.from_json("row_json", schema).alias("j"), F.col("portfolio").alias("_portfolio"),
                       F.col("run_id").alias("_run_id")).select("j.*", "_portfolio", "_run_id")

def load(e):
    entity_name, name = e["entity"], e["entity"].lower()
    rows = raw.where(F.col("entity") == entity_name)
    err = rows.where(F.col("error").isNotNull()).select("error").first()
    if err:
        raise ValueError(err["error"])
    bronze_rows = rows.count()
    if bronze_rows == 0:
        return {"bronze_rows": 0, "duplicates": 0, "silver_rows_written": 0}
    df = parsed(entity_name)
    source_cols = [c for c in df.columns if c not in ("_portfolio", "_run_id")]
    df = df.dropDuplicates(source_cols)                                         # BR-15
    dupes = bronze_rows - df.count()
    exprs, bad = [], []
    for c in source_cols:
        out, check = typed(c)
        exprs.append(out.alias(re.sub(r"\W+", "_", c).strip("_")))
        if check is not None:
            bad.append(F.sum(check.cast("int")).alias(c))
    if bad:
        failed = {c: n for c, n in df.select(*bad).first().asDict().items() if n}
        if failed:
            raise ValueError(f"values that do not cast: {failed}")
    silver = df.select(*exprs, "_portfolio", "_run_id", F.lit(run_id).alias("last_seen_run")).cache()
    n = silver.count()
    target = f"LH_Silver.dbo.{name}{target_suffix}"
    keys = [k.strip() for k in e["key_columns"].split(",")]
    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)
    elif e["load_type"] in ("dim", "windowed"):
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenMatchedUpdateAll().whenNotMatchedInsertAll().execute())           # BR-13
    else:
        in_window = (spark.read.table(target)
                     .where((F.col("_portfolio") == pid) & (F.col("Month") >= F.trunc(F.lit(win_from).cast("date"), "month"))
                            & (F.col("Month") <= F.lit(win_to).cast("date")))
                     .select("_portfolio", *keys))
        scope = silver.select("_portfolio", *keys).unionByName(in_window).distinct().cache()
        scope.count()
        on = "t._portfolio = s._portfolio AND " + " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        DeltaTable.forName(spark, target).alias("t").merge(scope.alias("s"), on).whenMatchedDelete().execute()
        silver.write.format("delta").mode("append").saveAsTable(target)
    return {"bronze_rows": bronze_rows, "duplicates": dupes, "silver_rows_written": n}

# ---- one entity, all due portfolios ----
e = json.loads(entity)
if force_fail and force_fail == e["entity"]:
    raise ValueError(f"forced failure for {e['entity']} (test)")
run_rows = (spark.read.table("LH_Bronze.dbo.bronze_raw")
            .where((F.col("run_id") == run_id) & (F.col("entity") == e["entity"])).cache())
results = []
for due in dues:
    pid, p = due["portfolio_id"], int(due["database_id"])
    win_from, win_to = (from_override, to_override) if backfill else (due["from_date"], due["to_date"])
    raw = run_rows.where(F.col("portfolio") == pid)
    r = load(e)
    res = {"portfolio_id": pid, "rows_written": r["silver_rows_written"], "warning": r.get("warning"), **r}
    if e["entity"] == "Dim_Property":          # the procedure takes next_from_date from this entity
        m = (spark.read.table(f"LH_Silver.dbo.dim_property{target_suffix}").where(F.col("_portfolio") == pid)
             .agg(F.add_months(F.min("PropertyLastClosedPeriod"), 1).alias("m")).first()["m"])
        res["next_from_date"] = m.isoformat() if m else None
    results.append(res)

seconds = round(time.time() - started, 1)
(spark.createDataFrame([(run_id, timing_tag, e["entity"], seconds, sum(x["rows_written"] for x in results),
                         datetime.datetime.utcnow())],
                       "run_id string, timing_tag string, entity string, seconds double, rows_written long, logged_utc timestamp")
 .write.format("delta").mode("append").saveAsTable("LH_Silver.dbo.silver_v2_timing"))
out = {"entity": e["entity"], "table": e["entity"].lower() + target_suffix, "status": "Succeeded",
       "seconds": seconds, "portfolios": results}
print(json.dumps(out, indent=1, default=str))
notebookutils.notebook.exit(json.dumps(out, default=str))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
