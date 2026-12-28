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
# META         }
# META       ]
# META     }
# META   }
# META }

# CELL ********************

display(spark.read.table("LH_Silver.dbo.dim_property").groupBy("_portfolio", "IsActive").count())

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
display(spark.read.table("LH_Silver.dbo.fact_financialmeasures")
        .where(F.col("Month") == "2023-12-01").groupBy("_portfolio").count().orderBy("_portfolio"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
display(spark.read.table("LH_Silver.dbo.fact_financialmeasures")
        .where(F.col("Month") == "2023-12-01").groupBy("_portfolio").count().orderBy("_portfolio"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

checks = {"fact_financialmeasures": ["PropertyId","AccountId","BookId","Month"],
          "fact_unitmeasures": ["UnitId","Month"],
          "fact_leasemeasures": ["LeaseId","Month"],
          "fact_tenantaging": ["TenantId","ChargeCodeId","Month"]}
for t, k in checks.items():
    n = spark.read.table(f"LH_Silver.dbo.{t}").groupBy("_portfolio", *k).count().where("count > 1").count()
    print(t, "→ keys with more than one row:", n)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
tables = [r.tableName for r in spark.sql("SHOW TABLES IN LH_Silver.dbo").collect()
          if not r.tableName.endswith("_v2") and r.tableName not in ("silver_v2_timing", "silver_load_log")
          and r.tableName.startswith(("dim_", "fact_"))]
rows = []
for t in tables:
    for r in spark.read.table(f"LH_Silver.dbo.{t}").groupBy("_portfolio").count().collect():
        rows.append((t, r["_portfolio"], r["count"]))
spark.createDataFrame(rows, "tbl string, portfolio string, n long") \
     .write.mode("overwrite").saveAsTable("LH_Silver.dbo.silver_counts_before")
display(spark.read.table("LH_Silver.dbo.silver_counts_before").orderBy("tbl", "portfolio"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

for t in [r.tableName for r in spark.sql("SHOW TABLES IN LH_Silver.dbo").collect() if r.tableName.endswith("_v2")]:
    spark.sql(f"DROP TABLE LH_Silver.dbo.{t}")
    print("dropped", t)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
t = "LH_Silver.dbo.fact_unitmeasures_v2"
src = spark.table(t).where("_portfolio = 'A'")
in_win  = src.where("Month = '2026-12-01'").limit(1).withColumn("Subtype", F.lit("T2_TEST_IN"))
out_win = src.where("Month = '2025-01-01'").limit(1).withColumn("Subtype", F.lit("T2_TEST_OUT"))
# in_win.unionByName(out_win).write.format("delta").mode("append").saveAsTable(t)
display(spark.table(t).where("Subtype LIKE 'T2_TEST%'").select("_portfolio", "UnitId", "Month", "Subtype"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

display(spark.table("LH_Silver.dbo.fact_unitmeasures_v2").where("Subtype LIKE 'T2_TEST%'").select("_portfolio", "UnitId", "Month", "Subtype"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

# MAGIC %%sql
# MAGIC DELETE FROM LH_Silver.dbo.fact_unitmeasures_v2 WHERE Subtype LIKE 'T2_TEST%'

# METADATA ********************

# META {
# META   "language": "sparksql",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

print(spark.table("LH_Silver.dbo.fact_unitmeasures_v2").where("Subtype LIKE 'T2_TEST%'").count())

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json
before = spark.table("LH_Silver.dbo.fact_tenantaging_v2").where("_portfolio = 'A'").count()

args = {
  "entity": json.dumps({"entity": "Fact_TenantAging", "load_type": "fact", "key_columns": "TenantId,ChargeCodeId,Month"}),
  "portfolios": json.dumps([{"portfolio_id": "A", "database_id": 15, "load_mode": "incremental",
                             "from_date": "2026-06-01T00:00:00", "to_date": "2026-12-31T00:00:00",
                             "run_id": "e6ce1844-27c3-436a-a89f-50381849b2f0", "dp05_ok": 1}]),
  "run_id": "imp27-T3-test", "timing_tag": "imp27 T3",
  "useRootDefaultLakehouse": True
}
try:
    notebookutils.notebook.run("NB_Silver_Entity_v2", 600, args)
    print("NOT REFUSED - guard did not fire")
except Exception as ex:
    msg = str(ex)
    print("REFUSED:", "DP-03" in msg)
    i = msg.find("DP-03")
    print(msg[max(0, i-300):i+100] if i >= 0 else msg[:1500])

after = spark.table("LH_Silver.dbo.fact_tenantaging_v2").where("_portfolio = 'A'").count()
print("A rows before:", before, "after:", after)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import json
t = "LH_Silver.dbo.fact_tenantaging_v2"
before = spark.table(t).where("_portfolio = 'C'").count()

args = {
  "entity": json.dumps({"entity": "Fact_TenantAging", "load_type": "fact", "key_columns": "TenantId,ChargeCodeId,Month"}),
  "portfolios": json.dumps([{"portfolio_id": "C", "database_id": 6, "load_mode": "incremental",
                             "from_date": "2026-11-01T00:00:00", "to_date": "2026-12-31T00:00:00",
                             "run_id": "e6ce1844-27c3-436a-a89f-50381849b2f0", "dp05_ok": 1}]),
  "run_id": "imp27-T5-test", "timing_tag": "imp27 T5",
  "useRootDefaultLakehouse": True
}
out = notebookutils.notebook.run("NB_Silver_Entity_v2", 600, args)
print("Exit:", out)

after = spark.table(t).where("_portfolio = 'C'").count()
print("C rows before:", before, "after:", after)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

INT_COLS = {"DaysInMonth","Indent","Beds","SquareFeet","TotalRooms","MarketRentRangeSort","SquareFeetRangeSort",
            "LeaseTermLengthInDays","PreviousLeaseTerm","LeaseArea"}
DEC_COLS = {"Days","Baths","LeaseTermLengthInMonths"}
rows = []
for t in [r.tableName for r in spark.sql("SHOW TABLES IN LH_Silver.dbo").collect() if r.tableName.endswith("_v2")]:
    for f in spark.table(f"LH_Silver.dbo.{t}").schema.fields:
        if f.name in INT_COLS | DEC_COLS:
            want = "int" if f.name in INT_COLS else "decimal"
            got = f.dataType.simpleString()
            rows.append((t, f.name, want, got, "OK" if got.startswith(want) else "WRONG"))
df = spark.createDataFrame(rows, "tbl string, col string, expected string, actual string, check string")
display(df.orderBy("check", "tbl", "col"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
def counts():
    rows = []
    for t in [r.tableName for r in spark.sql("SHOW TABLES IN LH_Silver.dbo").collect() if r.tableName.endswith("_v2")]:
        df = spark.table(f"LH_Silver.dbo.{t}")
        keys = ["_portfolio"] + (["Month"] if "Month" in df.columns else [])
        for r in df.groupBy(*keys).count().collect():
            rows.append((t, r["_portfolio"], str(r["Month"]) if "Month" in keys else "-", r["count"]))
    return spark.createDataFrame(rows, "tbl string, portfolio string, month string, n long")

counts().write.format("delta").mode("overwrite").saveAsTable("LH_Silver.dbo.imp27_snap")
import datetime; t9_start = datetime.datetime.utcnow(); print("snapshot saved, UTC", t9_start)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

snap = spark.table("LH_Silver.dbo.imp27_snap")
now = counts().withColumnRenamed("n", "n_after")
cmp = snap.join(now, ["tbl", "portfolio", "month"], "full")
print("cells compared:", cmp.count())
display(cmp.where("n IS NULL OR n_after IS NULL OR n <> n_after"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

for t in ["fact_financialmeasures_v2", "fact_unitmeasures_v2", "fact_leasemeasures_v2", "fact_tenantaging_v2"]:
    h = (spark.sql(f"DESCRIBE HISTORY LH_Silver.dbo.{t}")
         .where(F.col("timestamp") > F.lit(t9_start))
         .select("version", "timestamp", "operation",
                 F.col("operationMetrics.numTargetRowsInserted").alias("ins"),
                 F.col("operationMetrics.numTargetRowsUpdated").alias("upd"),
                 F.col("operationMetrics.numTargetRowsDeleted").alias("del")))
    print(t); display(h.orderBy("version"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
t = "LH_Silver.dbo.fact_financialmeasures_v2"
src = spark.table(t).where("_portfolio = 'A' AND Month = '2026-12-01'").limit(1)
fake = (src.withColumn("Month", F.lit("2027-06-01").cast(src.schema["Month"].dataType))
           .withColumn("AmountType", F.lit("T4_TEST")))
fake.write.format("delta").mode("append").saveAsTable(t)
b_before = spark.table("LH_Silver.dbo.fact_financialmeasures_v2").where("_portfolio = 'B'").count()
display(spark.table(t).where("AmountType = 'T4_TEST'").select("_portfolio", "PropertyId", "Month", "AmountType"))
print("B rows before:", b_before)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

print("T4 fake rows left:", spark.table(t).where("AmountType = 'T4_TEST'").count())
print("B rows after:", spark.table(t).where("_portfolio = 'B'").count(), "(before:", b_before, ")")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
b = (spark.table("LH_Bronze.dbo.bronze_raw").where("entity = 'Fact_UnitMeasures' AND error IS NULL")
     .select(F.get_json_object("row_json", "$.Days").cast("double").alias("d")).where("d IS NOT NULL"))
display(b.agg(F.count("*").alias("rows"),
              F.sum(F.when(F.col("d") != F.floor("d"), 1).otherwise(0)).alias("fractional"),
              F.min("d").alias("min"), F.max("d").alias("max")))
display(b.where(F.col("d") != F.floor("d")).distinct().limit(10))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
for ent, col in [("Fact_UnitMeasures", "Days"), ("Dim_UnitType", "Baths"), ("Dim_Lease", "LeaseTermLengthInMonths")]:
    s = (spark.table("LH_Bronze.dbo.bronze_raw").where(f"entity = '{ent}' AND error IS NULL")
         .select(F.get_json_object("row_json", f"$.{col}").alias("raw")).where("raw IS NOT NULL"))
    d = s.select(F.col("raw").cast("double").alias("d"))
    print(ent, col, "| fractional:", d.where(F.col("d") != F.floor("d")).count(),
          "| sample raw:", [r.raw for r in s.distinct().limit(5).collect()])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from delta.tables import DeltaTable
from pyspark.sql import functions as F

SCD = {
  "dim_property": ("PropertyId", ["PropertyName","PropertyCode","PostalAddress","PostalCity","PostalState","PostalZipCode",
                                  "PostalCountry","IsActive","IsAffordable","IsAssociation","IsCSH","IsCoOp","IsCommercial",
                                  "IsCondo","IsInternational","IsMilitary","IsPublicHousing","IsResidential","IsSenior","IsStudent"]),
  "dim_account":  ("AccountId",  ["Account","AccountCode","AccountDescription","AccountType","ParentAccountId",
                                  "ReportType","NormalBalance","ChartId"]),
}

def scd2_update(dim_table, hist_table, key, tracked, pid, load_month):
    """Keeps versions of the tracked columns for one portfolio. load_month = first day of the load's month."""
    src = (spark.table(dim_table).where(F.col("_portfolio") == pid).select(key, "_portfolio", *tracked)
           .withColumn("_row_hash", F.sha2(F.concat_ws("||", *[F.coalesce(F.col(c).cast("string"), F.lit("<null>")) for c in tracked]), 256)))
    first, end, lm = F.to_date(F.lit("1900-01-01")), F.to_date(F.lit("9999-12-31")), F.to_date(F.lit(load_month))

    if not spark.catalog.tableExists(hist_table):          # first run: today's rows become version 1
        (src.withColumn("_valid_from", first).withColumn("_valid_to", end).withColumn("_is_current", F.lit(True))
            .write.format("delta").saveAsTable(hist_table))
        return {"portfolio": pid, "new_versions": src.count()}

    hist = spark.table(hist_table).where(F.col("_portfolio") == pid)
    cur = hist.where("_is_current").select(key, "_row_hash")
    new = src.join(cur, [key, "_row_hash"], "left_anti")   # new keys + changed rows (same hash = nothing to do)
    known = hist.select(key).distinct().withColumn("_known", F.lit(True))
    new = (new.join(known, key, "left")
              .withColumn("_valid_from", F.when(F.col("_known"), lm).otherwise(first)).drop("_known")
              .withColumn("_valid_to", end).withColumn("_is_current", F.lit(True))).cache()
    n = new.count()
    if n == 0:
        return {"portfolio": pid, "new_versions": 0}

    # 1) close the current version of every changed key (same month twice: replace it instead)
    (DeltaTable.forName(spark, hist_table).alias("t")
       .merge(new.select(key).alias("s"), f"t.`{key}` = s.`{key}` AND t._is_current AND t._portfolio = '{pid}'")
       .whenMatchedDelete(condition=f"t._valid_from >= to_date('{load_month}')")
       .whenMatchedUpdate(set={"_valid_to": f"date_sub(to_date('{load_month}'), 1)", "_is_current": "false"})
       .execute())
    # 2) add the new versions
    new.write.format("delta").mode("append").saveAsTable(hist_table)
    return {"portfolio": pid, "new_versions": n}

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

spark.table("LH_Silver.dbo.dim_property").where("_portfolio = 'A'").write.format("delta").mode("overwrite").saveAsTable("LH_Silver.dbo.t_dim_property")
spark.sql("DROP TABLE IF EXISTS LH_Silver.dbo.t_property_history")
key, tracked = SCD["dim_property"]
T, H = "LH_Silver.dbo.t_dim_property", "LH_Silver.dbo.t_property_history"
pid = spark.table(T).orderBy("PropertyId").first()["PropertyId"]; pid2 = spark.table(T).orderBy(F.desc("PropertyId")).first()["PropertyId"]
print("test properties:", pid, pid2)
print("1 first run:", scd2_update(T, H, key, tracked, "A", "2026-12-01"))
print("2 rerun    :", scd2_update(T, H, key, tracked, "A", "2026-12-01"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
show = lambda p: display(spark.table(H).where(F.col("PropertyId") == p)
                         .select("PropertyId", "PropertyName", "IsActive", "_valid_from", "_valid_to", "_is_current").orderBy("_valid_from"))

# Test 3: the source renames a property (Jan 2027)
spark.sql(f"UPDATE {T} SET PropertyName = concat(PropertyName, ' RENAMED') WHERE PropertyId = {pid}")
print("3 rename :", scd2_update(T, H, key, tracked, "A", "2027-01-01"))
print("4 rerun  :", scd2_update(T, H, key, tracked, "A", "2027-01-01"))
show(pid)

# Test 5: a property is sold, IsActive true -> false (Feb 2027)
spark.sql(f"UPDATE {T} SET IsActive = false WHERE PropertyId = {pid2}")
print("5 sold   :", scd2_update(T, H, key, tracked, "A", "2027-02-01"))
show(pid2)

# Test 6: a property missing from the data stays current
spark.sql(f"DELETE FROM {T} WHERE PropertyId = {pid2}")
print("6 missing:", scd2_update(T, H, key, tracked, "A", "2027-03-01"))
print("  still current:", spark.table(H).where((F.col("PropertyId") == pid2) & F.col("_is_current")).count())

# Test 7: name at the time, joining facts to the version valid in each month
f = spark.table("LH_Silver.dbo.fact_financialmeasures").where((F.col("_portfolio") == "A") & (F.col("PropertyId") == pid))
h = spark.table(H).where(F.col("PropertyId") == pid)
display(f.join(h, "PropertyId").where("Month BETWEEN _valid_from AND _valid_to")
         .groupBy("PropertyName").agg(F.min("Month").alias("first_month"), F.max("Month").alias("last_month"), F.count("*").alias("rows")))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

for t in ["mlv.cfg_property_exclusion", "mlv.property_scope", "mlv.factfinancial"]:
    print("=====", t)
    print(spark.sql(f"SHOW CREATE TABLE LH_Gold.{t}").first()[0])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
facts = ["fact_financialmeasures", "fact_unitmeasures", "fact_leasemeasures", "fact_tenantaging"]
for t in facts:
    h = spark.sql(f"DESCRIBE HISTORY LH_Silver.dbo.{t}").where("timestamp < '2026-12-22 06:30:00'").agg(F.max("version")).first()[0]
    old = spark.read.option("versionAsOf", h).table(f"LH_Silver.dbo.{t}").where("Month >= '2027-01-01'")
    now = spark.table(f"LH_Silver.dbo.{t}").where("Month >= '2027-01-01'")
    print(t, "| version before:", h, "| 2027+ rows then:", old.count(), "| now:", now.count())

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
t = "LH_Silver.dbo.fact_financialmeasures"
old = spark.read.option("versionAsOf", 26).table(t).where("Month >= '2027-01-01'")
now = spark.table(t).where("Month >= '2027-01-01'")
print("before restore - 2027 rows now:", now.count(), "| in version 26:", old.count())

if now.count() == 0:
    old.select(*spark.table(t).columns).write.format("delta").mode("append").saveAsTable(t)

display(spark.table(t).where("Month >= '2027-01-01'").groupBy("_portfolio")
        .agg(F.count("*").alias("rows_2027"), F.min("Month").alias("from"), F.max("Month").alias("to")).orderBy("_portfolio"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

spark.table("LH_Silver.dbo.fact_financialmeasures").where("Month >= '2027-01-01'").groupBy("_portfolio").count().orderBy("_portfolio").show()

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
t = "LH_Silver.dbo.fact_financialmeasures"
now = spark.table(t).where("Month = '2026-12-01'").groupBy("_portfolio").count().withColumnRenamed("count", "now")
old = spark.read.option("versionAsOf", 26).table(t).where("Month = '2026-12-01'").groupBy("_portfolio").count().withColumnRenamed("count", "before_22dec")
display(old.join(now, "_portfolio", "full").orderBy("_portfolio"))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
(spark.table("LH_Bronze.dbo.bronze_raw")
   .where("run_id = '2332f15e-31fe-4343-8241-7be66234894c' AND portfolio = 'A' AND entity = 'Fact_FinancialMeasures'")
   .select(F.substring(F.get_json_object("row_json", "$.Month"), 1, 7).alias("month"))
   .groupBy("month").count().orderBy("month").show())

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

t = "LH_Silver.dbo.fact_financialmeasures"
cond = "_portfolio = 'A' AND Month = '2026-12-01'"
old = spark.read.option("versionAsOf", 26).table(t).where(cond)
now = spark.table(t).where(cond)
print("A Dec 2026 now:", now.count(), "| in version 26:", old.count())
if now.count() == 0:
    old.select(*spark.table(t).columns).write.format("delta").mode("append").saveAsTable(t)
print("A Dec 2026 after restore:", spark.table(t).where(cond).count())

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

spark.table("LH_Silver.dbo.fact_financialmeasures").where("Month >= '2027-01-01'").groupBy("_portfolio").count().orderBy("_portfolio").show()

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
a = spark.table("LH_Silver.dbo.fact_financialmeasures").where("_portfolio = 'A' AND Month >= '2027-01-01'")
cols = [c for c in a.columns if c not in ("_run_id", "last_seen_run")]
print("rows:", a.count(), "| distinct rows:", a.select(*cols).distinct().count())
a.groupBy("_run_id").count().show(truncate=False)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from pyspark.sql import functions as F
a = spark.table("LH_Silver.dbo.fact_financialmeasures").where("_portfolio = 'A' AND Month >= '2027-01-01'")
key = ["PropertyId", "AccountId", "BookId", "Month", "AmountType"]
print("rows:", a.count(), "| distinct keys:", a.select(*key).distinct().count())
a.groupBy("AmountType", "_run_id").count().orderBy("AmountType", "_run_id").show(truncate=False)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
