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

# MARKDOWN ********************

# # NB_Bronze_Silver
# Loads this run's Bronze rows (`LH_Bronze.dbo.bronze_raw`) of every due portfolio into Silver, one table per enabled entity in `config.source_control`, in one Spark session (task 06). Then deletes Bronze rows older than `bronze_keep_days`. Called once by `PL_Bronze_Ingest`. Returns JSON: per portfolio its window, one entry per entity and `next_from_date`;

# PARAMETERS CELL ********************

entities = "[]"         # JSON from Lookup_Entities: [{"entity", "load_type", "key_columns"}]
portfolios = "[]"       # JSON of the Lookup_Due rows: [{"portfolio_id", "load_mode", "from_date", "to_date", ...}]
run_id = ""             # @pipeline().RunId
from_override = ""      # pipeline FromDate / ToDate: both set = backfill of that range
to_override = ""
bronze_keep_days = "30" # Bronze rows older than this are deleted (refused below 7) 


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json, re, datetime
from delta.tables import DeltaTable
from pyspark.sql import functions as F

spark.conf.set("spark.sql.ansi.enabled", "false")   # a bad value casts to null, which the check below turns into a failure
keep_days = int(bronze_keep_days)
if keep_days < 7:
    raise ValueError(f"bronze_keep_days {keep_days} refused: keep at least 7 days of Bronze")
run_raw = spark.read.table("LH_Bronze.dbo.bronze_raw").where(F.col("run_id") == run_id).cache()
pid, p, raw, win_from, win_to = None, None, None, None, None    # pid = portfolio letter, p = its database_id; set per portfolio by the loop below (used by typed() and load())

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
    return "text"                                       # other flags, codes, counts (Silver rules list)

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

def parsed(entity):
    rows = raw.where(F.col("entity") == entity)
    schema = spark.read.option("primitivesAsString", True).json(rows.rdd.map(lambda r: r["row_json"])).schema
    return rows.select(F.from_json("row_json", schema).alias("j"), F.col("portfolio").alias("_portfolio"),
                       F.col("run_id").alias("_run_id")).select("j.*", "_portfolio", "_run_id")

def load(e):
    entity, name = e["entity"], e["entity"].lower()
    rows = raw.where(F.col("entity") == entity)
    err = rows.where(F.col("error").isNotNull()).select("error").first()
    if err:
        raise ValueError(err["error"])
    bronze_rows = rows.count()
    if bronze_rows == 0:
        return {"bronze_rows": 0, "duplicates": 0, "silver_rows_written": 0}   # a fact whose whole window is empty deletes nothing
    df = parsed(entity)
    source_cols = [c for c in df.columns if c not in ("_portfolio", "_run_id")]
    df = df.dropDuplicates(source_cols)                                         # BR-15
    dupes = bronze_rows - df.count()
    exprs, bad = [], []
    for c in source_cols:
        out, check = typed(c)
        exprs.append(out.alias(re.sub(r"\W+", "_", c).strip("_")))   # Delta refuses spaces: "0 - 30" -> "0_30"
        if check is not None:
            bad.append(F.sum(check.cast("int")).alias(c))
    if bad:
        failed = {c: n for c, n in df.select(*bad).first().asDict().items() if n}
        if failed:
            raise ValueError(f"values that do not cast: {failed}")
    silver = df.select(*exprs, "_portfolio", "_run_id", F.lit(run_id).alias("last_seen_run")).cache()
    n = silver.count()
    target = f"LH_Silver.dbo.{name}"
    keys = [k.strip() for k in e["key_columns"].split(",")]
    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)                       # first run creates the table
    elif e["load_type"] in ("dim", "windowed"):                          # windowed: only rows active in the window come
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)                    # global key: the portfolio is in it
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenMatchedUpdateAll().whenNotMatchedInsertAll().execute())           # rows not sent stay (BR-13)
    else:                                                                 # fact
        # shortcut: delete then append is two commits; a failure between them is repaired by rerunning the same window.
        # Scope = the pairs returned + the pairs already in Silver for the window's months, so a property-month the source
        # dropped goes too. Months after win_to (budget months of the current call) are only replaced when returned.
        in_window = (spark.read.table(target)
                     .where((F.col("_portfolio") == pid) & (F.col("Month") >= F.trunc(F.lit(win_from).cast("date"), "month"))
                            & (F.col("Month") <= F.lit(win_to).cast("date")))
                     .select("_portfolio", *keys))
        scope = silver.select("_portfolio", *keys).unionByName(in_window).distinct().cache()
        scope.count()                                                    # fix the scope before the target changes
        on = "t._portfolio = s._portfolio AND " + " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        DeltaTable.forName(spark, target).alias("t").merge(scope.alias("s"), on).whenMatchedDelete().execute()
        silver.write.format("delta").mode("append").saveAsTable(target)
    return {"bronze_rows": bronze_rows, "duplicates": dupes, "silver_rows_written": n}

def load_portfolio(todo):
    # DP-05: this portfolio's credentials must return this portfolio's database, else nothing of it is loaded.
    db = [r["DatabaseId"] for r in parsed("Dim_Database").select("DatabaseId").distinct().collect()]
    if db != [str(p)]:
        raise ValueError(f"portfolio {pid}: Dim_Database returned {db}, expected [{p}]")
    return [{"table": e["entity"].lower(), "status": "Succeeded", **load(e)} for e in todo]

def next_from_date():
    # BR-11: next window starts the month after the earliest closed period of this portfolio's properties.
    if not spark.catalog.tableExists("LH_Silver.dbo.dim_property"):
        return None
    m = (spark.read.table("LH_Silver.dbo.dim_property").where(F.col("_portfolio") == pid)
         .agg(F.add_months(F.min("PropertyLastClosedPeriod"), 1).alias("m")).first()["m"])
    return m.isoformat() if m else None

todo = json.loads(entities)
backfill = bool(from_override and to_override)
out = {"portfolios": []}
for due in json.loads(portfolios):
    pid, p = due["portfolio_id"], int(due["database_id"])
    win_from, win_to = (from_override, to_override) if backfill else (due["from_date"], due["to_date"])
    raw = run_raw.where(F.col("portfolio") == pid)
    entities_done = load_portfolio(todo)                                         # no error handling: an error fails the run
    out["portfolios"].append({"portfolio_id": pid, "load_mode": "backfill" if backfill else due["load_mode"],
                              "from_date": win_from, "to_date": win_to, "entities": entities_done,
                              "next_from_date": next_from_date()})

# Bronze retention: rows loaded more than keep_days ago go; on Sundays (UTC) also compact and clean old files.
now = datetime.datetime.utcnow()
cutoff = (now - datetime.timedelta(days=keep_days)).strftime("%Y-%m-%dT%H:%M:%SZ")
deleted = spark.sql(f"DELETE FROM LH_Bronze.dbo.bronze_raw WHERE load_ts < current_timestamp() - INTERVAL {keep_days} DAYS").first()[0]
sunday = now.weekday() == 6
if sunday:
    spark.sql("OPTIMIZE LH_Bronze.dbo.bronze_raw")
    spark.sql("VACUUM LH_Bronze.dbo.bronze_raw")                              # default 7-day file retention
out["bronze_retention"] = {"keep_days": keep_days, "cutoff_utc": cutoff, "rows_deleted": deleted, "optimize_vacuum": sunday}
print(json.dumps(out, indent=1))
notebookutils.notebook.exit(json.dumps(out))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
