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
# Loads ONE entity into Silver for every (portfolio, Bronze run) the pipeline passes in, oldest first.
# Called by PL_Silver_Load (ForEach over entities). Checks DP-05 and DP-03, merges facts in one MERGE per portfolio,
# keeps property/account history (DR-08) and returns next_from_date for Dim_Property (BR-11).

# PARAMETERS CELL ********************

entity = "{}"          # {"entity", "load_type", "key_columns"} from config.source_control
portfolios = "[]"      # [{"portfolio_id", "database_id", "load_mode", "from_date", "to_date"}] Bronze loaded in run_id
run_id = ""            # the Bronze run to load
from_override = ""     # both set = backfill of that range of months
to_override = ""
bronze_table = "LH_Bronze.dbo.bronze_raw"   # tests can point this to a copy of Bronze

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json, re, datetime
from delta.tables import DeltaTable
from pyspark.sql import functions as F

spark.conf.set("spark.sql.ansi.enabled", "false")      # a bad value casts to null; the cast check turns it into a failure
e = json.loads(entity)
name, load_type, keys = e["entity"], e["load_type"], [k.strip() for k in e["key_columns"].split(",")]
target = f"LH_Silver.dbo.{name.lower()}"
dues = json.loads(portfolios)                          # one row per (portfolio, Bronze run), oldest first (T1)
TREE = ("Dim_AccountTree", "Dim_AccountTreeAccount")   # DR-11: both tree tables follow the same verdict
need = {name, "Dim_Database"} | (set(TREE) if name in TREE else set())
bronze = (spark.read.table(bronze_table)
          .where(F.col("run_id").isin(sorted({d["run_id"] for d in dues})) & F.col("entity").isin(*need)).cache())

INT_COLS = {"Days", "DaysInMonth", "Beds", "TotalRooms", "SquareFeet", "Indent", "LeaseTermLengthInDays"}   # T6
DEC_COLS = {"Prepays", "Baths", "LeaseTermLengthInMonths"}                                                # real fractions in source

def rule(col):
    # Type by column name (profile of 10 Dec). BR-01: every id, incl. parent pointers.
    if col.endswith("Id") or col == "TotalInto":
        return "id"
    if col == "Month" or col.endswith(("Date", "Period")):
        return "date"
    if col in DEC_COLS or col.endswith(("Amount", "Rent", "Area")) or re.match(r"^(\d+ - \d+|Over \d+)$", col):
        return "decimal"
    if col in INT_COLS or col.endswith(("Term", "Sort")):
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
    elif kind == "int":
        out = F.when(v.rlike(r"^-?\d+(\.0+)?$"), v.cast("double").cast("int"))  # accepts 31 and 31.0
    else:
        out = v.cast("decimal(19,4)")
    return out, (v.isNotNull() & out.isNull())                                   # a value that did not cast

def parsed(rows):
    schema = spark.read.option("primitivesAsString", True).json(rows.rdd.map(lambda r: r["row_json"])).schema
    return rows.select(F.from_json("row_json", schema).alias("j"), F.col("portfolio").alias("_portfolio")).select("j.*", "_portfolio")

# DR-08: versions of property and account attributes, in their own history tables
SCD = {
  "Dim_Property": ("PropertyId", ["PropertyName", "PropertyCode", "PostalAddress", "PostalCity", "PostalState", "PostalZipCode",
                                  "PostalCountry", "IsActive", "IsAffordable", "IsAssociation", "IsCSH", "IsCoOp", "IsCommercial",
                                  "IsCondo", "IsInternational", "IsMilitary", "IsPublicHousing", "IsResidential", "IsSenior", "IsStudent"]),
  "Dim_Account":  ("AccountId",  ["Account", "AccountCode", "AccountDescription", "AccountType", "ParentAccountId",
                                  "ReportType", "NormalBalance", "ChartId"]),
}

def scd2_update(dim_table, hist_table, key, tracked, pid, load_month):
    src = (spark.table(dim_table).where(F.col("_portfolio") == pid).select(key, "_portfolio", *tracked)
           .withColumn("_row_hash", F.sha2(F.concat_ws("||", *[F.coalesce(F.col(c).cast("string"), F.lit("<null>")) for c in tracked]), 256)))
    first, end, lm = F.to_date(F.lit("1900-01-01")), F.to_date(F.lit("9999-12-31")), F.to_date(F.lit(load_month))
    if not spark.catalog.tableExists(hist_table):
        (src.withColumn("_valid_from", first).withColumn("_valid_to", end).withColumn("_is_current", F.lit(True))
            .write.format("delta").saveAsTable(hist_table))
        return src.count()
    hist = spark.table(hist_table).where(F.col("_portfolio") == pid)
    new = src.join(hist.where("_is_current").select(key, "_row_hash"), [key, "_row_hash"], "left_anti")
    known = hist.select(key).distinct().withColumn("_known", F.lit(True))
    new = (new.join(known, key, "left").withColumn("_valid_from", F.when(F.col("_known"), lm).otherwise(first)).drop("_known")
              .withColumn("_valid_to", end).withColumn("_is_current", F.lit(True))).cache()
    n = new.count()
    if n:
        (DeltaTable.forName(spark, hist_table).alias("t")
           .merge(new.select(key).alias("s"), f"t.`{key}` = s.`{key}` AND t._is_current AND t._portfolio = '{pid}'")
           .whenMatchedDelete(condition=f"t._valid_from >= to_date('{load_month}')")
           .whenMatchedUpdate(set={"_valid_to": f"date_sub(to_date('{load_month}'), 1)", "_is_current": "false"})
           .execute())
        new.write.format("delta").mode("append").saveAsTable(hist_table)
    return n

# DR-11 / BR-21: is this run's kw_is tree complete enough to replace the last one?
def tree_verdict(run_rows, pid):
    def rows_of(ent):
        r = run_rows.where((F.col("portfolio") == pid) & (F.col("entity") == ent))
        return parsed(r).collect() if r.take(1) else []
    tree, links = rows_of("Dim_AccountTree"), rows_of("Dim_AccountTreeAccount")
    ids_all = {r["AccountTreeDetailId"] for r in tree}
    parent = {r["AccountTreeDetailId"]: ((r["TotalInto"] or "").strip() or None) for r in tree if r["AccountTreeCode"] == "kw_is"}
    nodes = len(parent)
    roots = sum(1 for p in parent.values() if p is None)
    missing = sum(1 for p in parent.values() if p is not None and p not in parent)
    cycle = False
    for n in parent:                                    # walk up from every node; coming back to a node = a loop
        seen, cur = set(), n
        while cur is not None and cur in parent and not cycle:
            cycle = cur in seen
            seen.add(cur); cur = parent[cur]
        if cycle:
            break
    unmapped = sum(1 for r in links if r["AccountTreeDetailId"] not in ids_all)
    last = (spark.table("LH_Silver.dbo.dim_accounttree").where((F.col("_portfolio") == pid) & (F.col("AccountTreeCode") == "kw_is")).count()
            if spark.catalog.tableExists("LH_Silver.dbo.dim_accounttree") else 0)
    info = {"nodes": nodes, "last_complete_nodes": last, "roots": roots, "missing_parents": missing,
            "missing_pct": round(100.0 * missing / nodes, 1) if nodes else 100.0, "cycle": cycle, "unmapped_links": unmapped}
    why = ([f"{roots} roots"] if roots != 1 else []) + ([f"{missing} missing parents ({info['missing_pct']}%)"] if missing else []) \
        + (["cycle"] if cycle else []) + ([f"{unmapped} accounts mapped to missing nodes"] if unmapped else []) \
        + ([f"{nodes} nodes < last complete {last}"] if nodes < last else [])
    return (not why), "; ".join(why), info

def log_incident(rid, pid, info, why):
    row = [(rid, pid, "BR-21", "kw_is", info["nodes"], info["missing_parents"], float(info["missing_pct"]), why,
            datetime.datetime.utcnow())]
    (spark.createDataFrame(row, "run_id string, portfolio string, rule string, tree_code string, nodes int, "
                                "missing_parents int, missing_pct double, reason string, logged_utc timestamp")
          .write.format("delta").mode("append").saveAsTable("LH_Silver.dbo.silver_incident"))


def load(due):
    pid, db, rid = due["portfolio_id"], int(due["database_id"]), due["run_id"]
    win_from, win_to = (from_override, to_override) if from_override and to_override else (due["from_date"], due["to_date"])
    run_rows = bronze.where(F.col("run_id") == rid)
    # DP-05 safety net (the pipeline already filters on it)
    dbs = run_rows.where((F.col("portfolio") == pid) & (F.col("entity") == "Dim_Database"))
    found = sorted({r["DatabaseId"] for r in parsed(dbs).collect()}) if dbs.take(1) else []
    if found != [str(db)]:
        raise ValueError(f"{name} {pid}: Dim_Database returned {found}, expected [{db}] (DP-05)")

    rows = run_rows.where((F.col("portfolio") == pid) & (F.col("entity") == name))
    err = rows.where(F.col("error").isNotNull()).select("error").first()
    if err:
        raise ValueError(f"{name} {pid}: {err['error']}")
    if rows.where(F.col("database_id").cast("int") != db).take(1):                # T3 / DP-03
        raise ValueError(f"{name} {pid}: rows of another database in {pid}'s load; write refused (DP-03)")
    result = {"portfolio_id": pid, "run_id": rid, "status": "Succeeded", "bronze_rows": rows.count(), "rows_written": 0}
    if result["bronze_rows"] == 0:                                                 # T5: an empty answer deletes nothing
        result["warning"] = f"{name}: 0 rows for portfolio {pid}, months {str(win_from)[:7]}..{str(win_to)[:7]}; nothing deleted"
        return result
    if name in TREE:                                                               # DR-11: check the tree before writing
        ok, why, info = tree_verdict(run_rows, pid)
        result["tree_check"] = info
        if not ok:
            result["status"] = "Rejected"
            result["warning"] = f"tree for {pid} not loaded, last complete tree kept: {why} (BR-21)"
            if name == "Dim_AccountTree":                                          # one incident row per rejected tree
                log_incident(rid, pid, info, why)
            return result
    load_month = rows.agg(F.max("load_ts")).first()[0].date().replace(day=1).isoformat()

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
    silver = df.select(*exprs, "_portfolio", F.lit(rid).alias("_run_id"), F.lit(rid).alias("last_seen_run")).cache()
    result["rows_written"] = silver.count()

    if not spark.catalog.tableExists(target):
        silver.write.format("delta").saveAsTable(target)
    elif load_type in ("dim", "windowed"):
        # Upsert on the global key; rows the source stops sending stay (BR-13) ...
        on = " AND ".join(f"t.`{k}` = s.`{k}`" for k in keys)
        m = DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on).whenMatchedUpdateAll().whenNotMatchedInsertAll()
        if name in TREE:                                                         # ... except a trusted tree, which replaces
            m = m.whenNotMatchedBySourceDelete(condition=f"t._portfolio = '{pid}'")   # the portfolio's tree as a whole (DR-11)
        m.execute()
    else:
        # Fact: one MERGE makes this portfolio's months equal to what came back.
        last = silver.agg(F.max("Month")).first()[0]
        on = " AND ".join(f"t.`{c}` <=> s.`{c}`" for c in silver.columns if c not in ("_run_id", "last_seen_run"))
        # Delete only inside the months this run asked for or returned: from the window start to the later of the
        # window end and the last month returned (budgets). Months the run never asked for (e.g. next year's budget
        # when the due view stops at this month) are never touched.
        scope = (f"t._portfolio = '{pid}' AND t.Month >= trunc(to_date('{str(win_from)[:10]}'), 'MM') "
                 f"AND t.Month <= greatest(to_date('{str(win_to)[:10]}'), to_date('{last}'))")
        (DeltaTable.forName(spark, target).alias("t").merge(silver.alias("s"), on)
         .whenNotMatchedInsertAll().whenNotMatchedBySourceDelete(condition=scope).execute())

    if name in SCD:                                                              # DR-08: attribute history
        k, tracked = SCD[name]
        result["new_versions"] = scd2_update(target, f"{target}_history", k, tracked, pid, load_month)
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
    out = {"entity": name, "portfolios": [load(d) for d in dues]}
except Exception as ex:
    raise RuntimeError(f"Silver {name}: {type(ex).__name__}: {str(ex)[:400]}") from None
print(json.dumps(out, indent=1, default=str))
notebookutils.notebook.exit(json.dumps(out, default=str))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
