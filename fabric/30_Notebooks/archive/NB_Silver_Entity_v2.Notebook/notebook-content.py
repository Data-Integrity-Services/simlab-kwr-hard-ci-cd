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
dues = json.loads(portfolios)            # one row per (portfolio, Bronze run), oldest first
backfill = bool(from_override and to_override)
pid, p, raw, win_from, win_to, rid = None, None, None, None, None, None

INT_COLS = {"Days","DaysInMonth","Indent","Beds","SquareFeet","TotalRooms","MarketRentRangeSort","SquareFeetRangeSort",
            "LeaseTermLengthInDays","PreviousLeaseTerm","LeaseArea"}
DEC_COLS = {"Baths","LeaseTermLengthInMonths"}

def rule(col):
    if col in INT_COLS:
        return "int"
    if col in DEC_COLS:
        return "decimal"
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
    elif kind == "int":
        out = F.when(v.rlike(r"^-?\d+(\.0+)?$"), v.cast("double").cast("int"))                         # a fraction is flagged, not cut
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
    target = f"LH_Silver.dbo.{name}{target_suffix}"
    keys = [k.strip() for k in e["key_columns"].split(",")]
    is_fact = e["load_type"] == "fact"
    m_from = datetime.date.fromisoformat(str(win_from)[:7] + "-01")
    m_to = datetime.date.fromisoformat(str(win_to)[:10])
    rows = raw.where(F.col("entity") == entity_name)

    err = rows.where(F.col("error").isNotNull()).select("error").first()
    if err:
        raise ValueError(err["error"])
    # T3: every Bronze row must belong to this portfolio and database, or nothing is written
    if rows.where((F.col("portfolio") != pid) | (F.col("database_id").cast("int") != p)).limit(1).count():
        raise ValueError(f"{entity_name}: rows of another portfolio in {pid}'s load; write refused (DP-03)")

    bronze_rows = rows.count()
    if bronze_rows == 0:                                                         # T5: delete nothing, warn
        had = 0
        if spark.catalog.tableExists(target):
            t = spark.read.table(target).where(F.col("_portfolio") == pid)
            if is_fact:
                t = t.where((F.col("Month") >= F.lit(m_from)) & (F.col("Month") <= F.lit(m_to)))
            had = t.limit(1).count()
        warn = f"0 rows for portfolio {pid}, months {m_from}..{m_to}; nothing deleted" if had else None
        return {"bronze_rows": 0, "duplicates": 0, "silver_rows_written": 0, "warning": warn}

    df = parsed(entity_name)
    source_cols = [c for c in df.columns if c not in ("_portfolio", "_run_id")]
    df = df.dropDuplicates(source_cols)                                          # BR-15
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
    silver = df.select(*exprs, "_portfolio", "_run_id", F.lit(rid).alias("last_seen_run")).cache()
    n = silver.count()

    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)
    elif not is_fact:                                                            # dims: merge, never delete (BR-13)
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenMatchedUpdateAll().whenNotMatchedInsertAll().execute())
    else:                                                                        # T2: facts in ONE commit
        call_month = rows.agg(F.trunc(F.max("load_ts"), "month")).first()[0]
        scope = f"t._portfolio = '{pid}' AND t.Month >= '{m_from}'"
        if call_month is None or m_to < call_month:      # window in the past: stop at its end
            scope += f" AND t.Month <= '{m_to}'"         # window reaches this month: future budgets too (T4)
        on = "t._portfolio = s._portfolio AND " + " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenMatchedUpdateAll().whenNotMatchedInsertAll()
         .whenNotMatchedBySourceDelete(condition=scope).execute())
    return {"bronze_rows": bronze_rows, "duplicates": dupes, "silver_rows_written": n, "warning": None}

# ---- one entity, every (portfolio, Bronze run) in order ----
e = json.loads(entity)
if force_fail and force_fail == e["entity"]:
    raise ValueError(f"forced failure for {e['entity']} (test)")
run_ids = sorted({d["run_id"] for d in dues})
run_rows = (spark.read.table("LH_Bronze.dbo.bronze_raw")
            .where(F.col("run_id").isin(run_ids) & (F.col("entity") == e["entity"])).cache())
results = []
for due in dues:                                         # Lookup_Run gives them oldest first (T1)
    pid, p, rid = due["portfolio_id"], int(due["database_id"]), due["run_id"]
    win_from, win_to = (from_override, to_override) if backfill else (due["from_date"], due["to_date"])
    raw = run_rows.where((F.col("run_id") == rid) & (F.col("portfolio") == pid))
    r = load(e)
    res = {"portfolio_id": pid, "run_id": rid, "rows_written": r["silver_rows_written"], **r}
    if e["entity"] == "Dim_Property":
        m = (spark.read.table(f"LH_Silver.dbo.dim_property{target_suffix}").where(F.col("_portfolio") == pid)
             .agg(F.add_months(F.min("PropertyLastClosedPeriod"), 1).alias("m")).first()["m"])
        res["next_from_date"] = m.isoformat() if m else None
    results.append(res)

seconds = round(time.time() - started, 1)
(spark.createDataFrame([(run_id, timing_tag, e["entity"], x["portfolio_id"], x["run_id"], x["rows_written"],
                         x["warning"], seconds, datetime.datetime.utcnow()) for x in results],
                       "pipeline_run string, timing_tag string, entity string, portfolio string, bronze_run string, "
                       "rows_written long, warning string, seconds double, logged_utc timestamp")
 .write.format("delta").mode("append").saveAsTable("LH_Silver.dbo.silver_load_log"))
out = {"entity": e["entity"], "status": "Succeeded", "seconds": seconds, "portfolios": results}
print(json.dumps(out, indent=1, default=str))
notebookutils.notebook.exit(json.dumps(out, default=str))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
