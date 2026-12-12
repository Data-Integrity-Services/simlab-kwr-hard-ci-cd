# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "bb6879e1-4b94-4f9d-8c16-dd6c4b1ebb9e",
# META       "default_lakehouse_name": "LH_Bronze",
# META       "default_lakehouse_workspace_id": "e1d71b26-153a-4bee-b3dc-268e88b35967",
# META       "known_lakehouses": [
# META         {
# META           "id": "bb6879e1-4b94-4f9d-8c16-dd6c4b1ebb9e"
# META         },
# META         {
# META           "id": "c1a8d81c-d212-4414-a69b-31135da35739"
# META         }
# META       ]
# META     }
# META   }
# META }

# PARAMETERS CELL ********************

mode = "entity"          # "check" | "entity" | "finish" | "compare" (manual count check v1 vs v2)
entity = "{}"            # entity mode: one row of Lookup_Entities: {"entity", "load_type", "key_columns"}
portfolios = "[]"        # JSON of due portfolios: [{"portfolio_id", "database_id", "load_mode", "from_date", "to_date", ...}]
run_id = ""              # the Bronze run to load (@pipeline().parameters.BronzeRunId)
from_override = ""       # both set = backfill of that range
to_override = ""
bronze_keep_days = "30"  # finish mode: Bronze rows older than this are deleted (refused below 7)
target_suffix = "_v2"    # "_v2" while comparing with v1; "" if v2 replaces v1
timing_tag = ""          # label of the test run, e.g. "v2 batch4 tag" (timing table)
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

spark.conf.set("spark.sql.ansi.enabled", "false")   # a bad value casts to null, which the check below turns into a failure
started = time.time()
dues = json.loads(portfolios)
backfill = bool(from_override and to_override)
pid, p, raw, win_from, win_to = None, None, None, None, None    # set per portfolio by the loops below (used by typed() and load())

# ---------- unchanged from v1 (NB_Bronze_Silver) except the target name ----------
def rule(col):
    # Type by column name, from the step 2 profile of A (BUILD-LOG 10 Dec). BR-01: every id, incl. parent pointers.
    if col.endswith("Id") or col == "TotalInto":
        return "id"
    if col == "Month" or col.endswith("Date") or col.endswith("Period"):
        return "date"                                   # yyyy-MM-dd or yyyy-MM-ddTHH:mm:ss
    if col.endswith(("Amount", "Rent")) or col == "Prepays" or re.match(r"^(\d+ - \d+|Over \d+)$", col):
        return "decimal"                                # dot decimal separator
    if re.match(r"^(Is|Has)[A-Z]", col):
        return "bool"                                   # profiled: only 'true' / 'false'
    return "text"

def typed(col):
    v = F.when(F.trim(F.col(f"`{col}`")) != "", F.trim(F.col(f"`{col}`")))   # '' and spaces = missing
    kind = rule(col)
    if kind == "id":
        n = v.cast("bigint")
        out = F.lit(100000000000 * p) * F.when(n < 0, -1).otherwise(1) + n      # BR-01; id 0 is positive; null stays null
    elif kind == "date":
        out = F.when(v.rlike(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$"), F.to_date(v.substr(1, 10), "yyyy-MM-dd"))
    elif kind == "bool":
        out = F.when(F.lower(v) == "true", True).when(F.lower(v) == "false", False)
    elif kind == "decimal":
        out = v.cast("decimal(19,4)")
    else:
        return F.col(f"`{col}`"), None
    return out, (v.isNotNull() & out.isNull())                                   # a value that did not cast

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
    target = f"LH_Silver.dbo.{name}{target_suffix}"                               # v2: separate tables while comparing
    keys = [k.strip() for k in e["key_columns"].split(",")]
    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)
    elif e["load_type"] in ("dim", "windowed"):
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenMatchedUpdateAll().whenNotMatchedInsertAll().execute())           # rows not sent stay (BR-13)
    else:                                                                 # fact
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

def next_from_date():
    t = f"LH_Silver.dbo.dim_property{target_suffix}"
    if not spark.catalog.tableExists(t):
        return None
    m = (spark.read.table(t).where(F.col("_portfolio") == pid)
         .agg(F.add_months(F.min("PropertyLastClosedPeriod"), 1).alias("m")).first()["m"])
    return m.isoformat() if m else None
# ---------- end of v1 logic ----------

def use_portfolio(due, run_rows):
    global pid, p, raw, win_from, win_to
    pid, p = due["portfolio_id"], int(due["database_id"])
    win_from, win_to = (from_override, to_override) if backfill else (due["from_date"], due["to_date"])
    raw = run_rows.where(F.col("portfolio") == pid)

bronze = spark.read.table("LH_Bronze.dbo.bronze_raw").where(F.col("run_id") == run_id)

if mode == "check":
    # DP-05: this portfolio's credentials must return this portfolio's database. A failed portfolio is left out, not fatal.
    run_rows = bronze.where(F.col("entity") == "Dim_Database").cache()
    ok, failed = [], []
    for due in dues:
        use_portfolio(due, run_rows)
        db = [r["DatabaseId"] for r in parsed("Dim_Database").select("DatabaseId").distinct().collect()]
        (ok.append(due) if db == [str(p)] else failed.append({"portfolio_id": pid, "reason": f"Dim_Database returned {db}, expected [{p}]"}))
    out = {"mode": "check", "ok": ok, "failed": failed}

elif mode == "entity":
    e = json.loads(entity)
    if force_fail and force_fail == e["entity"]:
        raise ValueError(f"forced failure for {e['entity']} (IMP-17 test)")
    run_rows = bronze.where(F.col("entity") == e["entity"]).cache()            # only this entity's Bronze rows
    results = []
    for due in dues:
        use_portfolio(due, run_rows)
        results.append({"portfolio_id": pid, **load(e)})
    seconds = round(time.time() - started, 1)
    (spark.createDataFrame([(run_id, timing_tag, e["entity"], seconds, sum(r["silver_rows_written"] for r in results),
                             datetime.datetime.utcnow())],
                           "run_id string, timing_tag string, entity string, seconds double, rows_written long, logged_utc timestamp")
     .write.format("delta").mode("append").saveAsTable("LH_Silver.dbo.silver_v2_timing"))
    out = {"mode": "entity", "table": e["entity"].lower() + target_suffix, "status": "Succeeded",
           "seconds": seconds, "portfolios": results}

elif mode == "finish":
    keep_days = int(bronze_keep_days)
    if keep_days < 7:
        raise ValueError(f"bronze_keep_days {keep_days} refused: keep at least 7 days of Bronze")
    nxt = []
    for due in dues:
        use_portfolio(due, bronze)
        nxt.append({"portfolio_id": pid, "load_mode": "backfill" if backfill else due["load_mode"],
                    "from_date": win_from, "to_date": win_to, "next_from_date": next_from_date()})
    now = datetime.datetime.utcnow()
    deleted = spark.sql(f"DELETE FROM LH_Bronze.dbo.bronze_raw WHERE load_ts < current_timestamp() - INTERVAL {keep_days} DAYS").first()[0]
    sunday = now.weekday() == 6
    if sunday:
        spark.sql("OPTIMIZE LH_Bronze.dbo.bronze_raw")
        spark.sql("VACUUM LH_Bronze.dbo.bronze_raw")
    out = {"mode": "finish", "portfolios": nxt,
           "bronze_retention": {"keep_days": keep_days, "rows_deleted": deleted, "optimize_vacuum": sunday}}
elif mode == "compare":
    # IMP-17 count check: rows written by run_id in v1 tables vs v2 tables, per table and portfolio. Run by hand.
    rows = []
    for t in [r.tableName for r in spark.sql("SHOW TABLES IN LH_Silver.dbo").collect()]:
        if t.endswith("_v2") and t != "silver_v2_timing" and spark.catalog.tableExists(f"LH_Silver.dbo.{t[:-3]}"):
            for name, ver in ((t[:-3], "v1"), (t, "v2")):
                for r in (spark.read.table(f"LH_Silver.dbo.{name}").where(F.col("last_seen_run") == run_id)
                          .groupBy("_portfolio").count().collect()):
                    rows.append((t[:-3], r["_portfolio"], ver, r["count"]))
    cmp = (spark.createDataFrame(rows, "entity string, portfolio string, version string, n long")
           .groupBy("entity", "portfolio").pivot("version", ["v1", "v2"]).sum("n")
           .withColumn("equal", F.col("v1").eqNullSafe(F.col("v2"))).orderBy("entity", "portfolio"))
    display(cmp)
    out = {"mode": "compare", "all_equal": cmp.where(~F.col("equal")).count() == 0}
else:
    raise ValueError(f"unknown mode {mode}")

print(json.dumps(out, indent=1, default=str))
notebookutils.notebook.exit(json.dumps(out, default=str))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
