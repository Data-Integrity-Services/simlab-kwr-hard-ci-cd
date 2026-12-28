# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "c1a8d81c-d212-4414-a69b-31135da35739",
# META       "default_lakehouse_name": "LH_Silver",
# META       "default_lakehouse_workspace_id": "e1d71b26-153a-4bee-b3dc-268e88b35967",
# META       "known_lakehouses": [
# META         {
# META           "id": "c1a8d81c-d212-4414-a69b-31135da35739"
# META         },
# META         {
# META           "id": "bb6879e1-4b94-4f9d-8c16-dd6c4b1ebb9e"
# META         }
# META       ]
# META     }
# META   }
# META }

# MARKDOWN ********************

# # NB_Silver_Entity
# Loads ONE entity of one Bronze run into Silver, for the portfolios Bronze loaded in that run.
# Called by PL_Silver_Load (ForEach over entities). Returns one result per portfolio; for Dim_Property also
# next_from_date, which config.usp_silver_finish saves as the next window start. Nothing else: no windows, no retention.

# PARAMETERS CELL ********************

entity = "{}"          # {"entity", "load_type", "key_columns"} from config.source_control
portfolios = "[]"      # [{"portfolio_id", "database_id", "load_mode", "from_date", "to_date"}] Bronze loaded in run_id
run_id = ""            # the Bronze run to load
from_override = ""     # both set = backfill of that range of months
to_override = ""

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json, re
from delta.tables import DeltaTable
from pyspark.sql import functions as F

spark.conf.set("spark.sql.ansi.enabled", "false")      # a bad value casts to null; the cast check turns it into a failure
e = json.loads(entity)
name, load_type, keys = e["entity"], e["load_type"], [k.strip() for k in e["key_columns"].split(",")]
target = f"LH_Silver.dbo.{name.lower()}"
bronze = (spark.read.table("LH_Bronze.dbo.bronze_raw")
          .where((F.col("run_id") == run_id) & F.col("entity").isin(name, "Dim_Database")).cache())


def rule(col):
    # Type by column name (profile of 10 Dec). BR-01: every id, incl. parent pointers.
    if col.endswith("Id") or col == "TotalInto":
        return "id"
    if col == "Month" or col.endswith(("Date", "Period")):
        return "date"
    if col.endswith(("Amount", "Rent", "Area")) or col in ("Prepays", "Baths") or re.match(r"^(\d+ - \d+|Over \d+)$", col):
        return "decimal"
    if col in ("Days", "DaysInMonth", "Beds", "TotalRooms", "SquareFeet") or col.endswith(("Term", "Sort")):
        return "int"
    if re.match(r"^(Is|Has)[A-Z]", col):
        return "bool"
    return "text"


def typed(col, db):
    v = F.when(F.trim(F.col(f"`{col}`")) != "", F.trim(F.col(f"`{col}`")))      # '' and spaces = missing
    kind = rule(col)
    if kind == "text":
        return F.col(f"`{col}`"), None
    if kind == "id":
        n = v.cast("bigint")
        out = F.lit(100000000000 * db) * F.when(n < 0, -1).otherwise(1) + n      # BR-01: global id
    elif kind == "date":
        out = F.when(v.rlike(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$"), F.to_date(v.substr(1, 10)))
    elif kind == "bool":
        out = F.when(F.lower(v) == "true", True).when(F.lower(v) == "false", False)
    else:
        out = v.cast("decimal(19,4)" if kind == "decimal" else "int")
    return out, (v.isNotNull() & out.isNull())                                   # a value that did not cast


def parsed(rows):
    schema = spark.read.option("primitivesAsString", True).json(rows.rdd.map(lambda r: r["row_json"])).schema
    return rows.select(F.from_json("row_json", schema).alias("j"), F.col("portfolio").alias("_portfolio")).select("j.*", "_portfolio")


def load(due):
    pid, db = due["portfolio_id"], int(due["database_id"])
    win_from, win_to = (from_override, to_override) if from_override and to_override else (due["from_date"], due["to_date"])
    # DP-05: this portfolio's credentials must have returned this portfolio's database.
    dbs = bronze.where((F.col("portfolio") == pid) & (F.col("entity") == "Dim_Database"))
    found = sorted({r["DatabaseId"] for r in parsed(dbs).collect()}) if dbs.take(1) else []
    if found != [str(db)]:
        return {"portfolio_id": pid, "status": "Rejected", "warning": f"Dim_Database returned {found}, expected [{db}]"}

    rows = bronze.where((F.col("portfolio") == pid) & (F.col("entity") == name))
    err = rows.where(F.col("error").isNotNull()).select("error").first()
    if err:
        raise ValueError(f"{name} {pid}: {err['error']}")
    result = {"portfolio_id": pid, "status": "Succeeded", "bronze_rows": rows.count(), "rows_written": 0}
    if result["bronze_rows"] == 0:
        return result                                                            # an empty answer deletes nothing

    df = parsed(rows)
    cols = [c for c in df.columns if c != "_portfolio"]
    df = df.dropDuplicates(cols)                                                 # BR-15
    exprs, checks = [], []
    for c in cols:
        out, check = typed(c, db)
        exprs.append(out.alias(re.sub(r"\W+", "_", c).strip("_")))              # Delta refuses spaces: "0 - 30" -> "0_30"
        if check is not None:
            checks.append(F.sum(check.cast("int")).alias(c))
    failed = {c: n for c, n in df.select(*checks).first().asDict().items() if n} if checks else {}
    if failed:
        raise ValueError(f"{name} {pid}: values that do not cast: {failed}")
    silver = df.select(*exprs, "_portfolio", F.lit(run_id).alias("_run_id"), F.lit(run_id).alias("last_seen_run")).cache()
    result["rows_written"] = silver.count()

    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)
    elif load_type in ("dim", "windowed"):
        # Upsert on the global key; rows the source stops sending stay (BR-13).
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on).whenMatchedUpdateAll().whenNotMatchedInsertAll().execute()
    else:
        # Fact: one MERGE makes this portfolio's months equal to what came back (identical rows stay, new rows go in,
        # rows that did not come back go). Months run from the window start to the last month returned (budgets).
        last = silver.agg(F.max("Month")).first()[0]
        on = " AND ".join(f"t.`{c}` <=> s.`{c}`" for c in silver.columns if c not in ("_run_id", "last_seen_run"))
        scope = (f"t._portfolio = '{pid}' AND t.Month >= trunc(to_date('{str(win_from)[:10]}'), 'MM') "
                 f"AND t.Month <= greatest(to_date('{str(win_to)[:10]}'), to_date('{last}'))")
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenNotMatchedInsertAll().whenNotMatchedBySourceDelete(condition=scope).execute())

    if name == "Dim_Property":                                                   # BR-11: month after the earliest closed period
        m = (spark.read.table(target).where(F.col("_portfolio") == pid)
             .agg(F.add_months(F.min("PropertyLastClosedPeriod"), 1)).first()[0])
        result["next_from_date"] = m.isoformat() if m else None
    return result

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

try:
    out = {"entity": name, "portfolios": [load(due) for due in json.loads(portfolios)]}   # a rejected portfolio does not stop the others
except Exception as ex:
    # Entity first, so etl_log names what broke; the full stack stays in the notebook run log.
    raise RuntimeError(f"Silver {name}: {type(ex).__name__}: {str(ex)[:400]}") from None
print(json.dumps(out, indent=1, default=str))
rejected = [(r["portfolio_id"], r["warning"]) for r in out["portfolios"] if r["status"] == "Rejected"]
if rejected:
    raise ValueError(f"{name}: rejected {rejected}")                             # run goes red, no window moves
notebookutils.notebook.exit(json.dumps(out, default=str))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
