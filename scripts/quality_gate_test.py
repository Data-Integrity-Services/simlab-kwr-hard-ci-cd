"""Automated TEST quality gate (RE-07 / IMP-41 / A9).

Runs data checks against an environment's WH_Config, LH_Gold, and SM_KW_Portfolio.
Exits non-zero if any blocking check fails so CI/CD blocks promotion to PROD-like.

Usage:
  python scripts/quality_gate_test.py --env test
  python scripts/quality_gate_test.py --env dev --simulate-fail
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request

SQL_COPT_SS_ACCESS_TOKEN = 1256

ENVS = {
    "dev": {
        "workspace_id": "e1d71b26-153a-4bee-b3dc-268e88b35967",
        "wh_endpoint": "aef3bku7ecfe5e3w3vgnrgsdye-eyn5pyj2cxxexm64e2hirm2zm4.datawarehouse.fabric.microsoft.com",
        "sm_id": "bc5cdfa6-bbe3-451d-aa8c-c7fc534a4ed4",
    },
    "test": {
        "workspace_id": "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60",
        "wh_endpoint": "aef3bku7ecfe5e3w3vgnrgsdye-wi72codevsbevlbmdvvtuj6kma.datawarehouse.fabric.microsoft.com",
        "sm_id": "9552d20c-b378-4b5f-a480-01aa24f99c27",
    },
    "prod": {
        "workspace_id": "c2ff2037-e9eb-4e7f-8bb8-25c7fc8a8dd7",
        "wh_endpoint": "aef3bku7ecfe5e3w3vgnrgsdye-g4qp7qxl5f7u5c5yexd7zcun24.datawarehouse.fabric.microsoft.com",
        "sm_id": "d1f72fa9-35a7-4cad-901e-47201a24ce4e",
    },
}

FACT_GRAINS = {
    "factfinancial": "PortfolioKey, PropertyKey, AccountKey, BookKey, MonthKey, AmountType",
    "factunitoccupancy": "PortfolioKey, PropertyKey, UnitKey, MonthKey",
    "factleaseactivity": "PortfolioKey, PropertyKey, UnitKey, LeaseKey, MonthKey, LeaseEvent",
    "factarrears": "PortfolioKey, PropertyKey, LeaseKey, TenantId, ChargeCodeKey, MonthKey",
}

CORE_DIMS = [
    "dimportfolio",
    "dimproperty",
    "dimaccount",
    "dimbook",
    "dimmonth",
    "dimunit",
    "dimlease",
    "dimchargecode",
]


def get_token(resource: str) -> str:
    env_key = f"GATE_TOKEN_{resource.split('//')[1].split('.')[0].upper()}"
    if os.environ.get(env_key):
        return os.environ[env_key]
    out = subprocess.check_output(
        ["az", "account", "get-access-token", "--resource", resource, "--query", "accessToken", "-o", "tsv"],
        text=True,
        shell=(os.name == "nt"),
    ).strip()
    if not out:
        raise RuntimeError(f"Empty token for {resource}")
    return out


def connect_sql(server: str, database: str, sql_token: str):
    import mssql_python

    tok_bytes = sql_token.encode("utf-16-le")
    return mssql_python.connect(
        f"Server={server};Database={database};Encrypt=yes;",
        attrs_before={SQL_COPT_SS_ACCESS_TOKEN: struct.pack("<I", len(tok_bytes)) + tok_bytes},
    )


def query_all(conn, sql: str):
    cur = conn.cursor()
    cur.execute(sql)
    rows = cur.fetchall()
    cur.close()
    return rows


def dax_smoke_test(workspace_id: str, sm_id: str, pbi_token: str) -> tuple[bool, str]:
    url = f"https://api.powerbi.com/v1.0/myorg/groups/{workspace_id}/datasets/{sm_id}/executeQueries"
    payload = {
        "queries": [
            {
                "query": (
                    "EVALUATE ROW("
                    "\"Portfolios\", COUNTROWS(FILTER(DimPortfolio, DimPortfolio[PortfolioCode] <> \"UNKNOWN\")), "
                    "\"FactRows\", COUNTROWS(FactFinancial), "
                    "\"ReportingMonth\", [Reporting month]"
                    ")"
                )
            }
        ],
        "serializerSettings": {"includeNulls": True},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {pbi_token}", "Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}: {e.read().decode('utf-8', errors='replace')[:300]}"
    dt = time.time() - t0
    rows = data.get("results", [{}])[0].get("tables", [{}])[0].get("rows", [])
    if not rows:
        return False, "executeQueries returned 0 rows"
    r = rows[0]
    p_cnt = r.get("[Portfolios]") or 0
    f_cnt = r.get("[FactRows]") or 0
    ok = p_cnt > 0 and f_cnt > 0 and dt < 30.0
    return ok, f"portfolios={p_cnt}, fact_rows={f_cnt}, reporting_month={r.get('[ReportingMonth]')}, {dt:.2f}s"


def model_health_check(workspace_id: str, sm_id: str, pbi_token: str) -> tuple[bool, str]:
    """Model exists, has RLS (why DAX was refused) and its latest refresh/framing did not fail."""
    base = f"https://api.powerbi.com/v1.0/myorg/groups/{workspace_id}/datasets/{sm_id}"

    def get(url):
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {pbi_token}"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))

    try:
        ds = get(base)
        refreshes = get(base + "/refreshes?$top=1").get("value", [])
    except urllib.error.HTTPError as e:
        return False, f"model check HTTP {e.code}: {e.read().decode('utf-8', errors='replace')[:300]}"
    if not ds.get("isEffectiveIdentityRolesRequired"):
        return False, "DAX refused (401) on a model without RLS: check the service principal's access"
    if not refreshes:
        return False, "RLS model: no refresh history"
    last = refreshes[0]
    ok = last.get("status") in ("Completed", "Unknown")  # Unknown = still running
    return ok, (f"RLS model, DAX not allowed for a service principal; model {ds.get('name')} found, "
                f"last {last.get('refreshType')} {last.get('status')} at {last.get('endTime') or last.get('startTime')}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--env", default="test", choices=ENVS.keys())
    ap.add_argument("--wh-endpoint", default="")
    ap.add_argument("--workspace-id", default="")
    ap.add_argument("--sm-id", default="")
    ap.add_argument("--skip-dax", action="store_true")
    ap.add_argument("--max-dq-age-days", type=int, default=14)
    ap.add_argument("--simulate-fail", action="store_true", help="Force one blocking failure to prove A9 blocks promotion.")
    args = ap.parse_args()

    cfg = ENVS[args.env]
    wh_ep = args.wh_endpoint or os.environ.get("WH_CONFIG_SQL_ENDPOINT") or cfg["wh_endpoint"]
    ws_id = args.workspace_id or os.environ.get("FABRIC_WORKSPACE_ID") or cfg["workspace_id"]
    sm_id = args.sm_id or os.environ.get("SM_KW_PORTFOLIO_ID") or cfg["sm_id"]

    results: list[tuple[str, bool, str]] = []

    def check(name: str, ok: bool, detail: str):
        results.append((name, ok, detail))
        tag = "PASS" if ok else "FAIL"
        print(f"[{tag}] {name}: {detail}")

    print(f"=== Quality gate ({args.env.upper()}) ===")
    sql_token = get_token("https://database.windows.net/")

    # 1. WH_Config checks
    wh = connect_sql(wh_ep, "WH_Config", sql_token)
    try:
        ref = query_all(wh, "SELECT TOP 1 run_id, last_refresh_utc FROM log.gold_refresh ORDER BY last_refresh_utc DESC")
        check("gold_refresh_exists", bool(ref), str(ref[0]) if ref else "no gold_refresh row")

        # DQ errors block promotion (DP-09 / RE-07)
        dq_errs = query_all(
            wh,
            "SELECT layer, run_id, portfolio, errors, warnings, status "
            "FROM log.v_dq_status "
            "WHERE errors > 0 OR status = 'Failed' "
            "ORDER BY layer, portfolio",
        )
        err_detail = []
        if dq_errs:
            run_ids = sorted({r[1] for r in dq_errs})
            quoted = ",".join(f"'{rid}'" for rid in run_ids)
            err_detail = query_all(
                wh,
                f"SELECT layer, rule_id, portfolio, status, failed_rows FROM log.dq_result "
                f"WHERE run_id IN ({quoted}) AND severity = 'error' AND status IN ('Failed', 'Error')",
            )
        check("dq_no_error_failures", len(dq_errs) == 0, f"{len(dq_errs)} failing portfolio/layer row(s): {err_detail[:5] or dq_errs[:5]}")

        # DQ warnings are informational only (never block)
        dq_warns = query_all(
            wh,
            "SELECT COALESCE(SUM(warnings), 0) FROM log.v_dq_status",
        )[0][0]
        print(f"[INFO] dq_warnings: {dq_warns} warning(s) in log.v_dq_status (non-blocking)")

        # DQ freshness: the data now in Gold must have been checked. Passes if
        # log.dq_result has rows for the latest Gold run id (DQ between build and
        # publish, #104), otherwise if the latest DQ run is after the latest Gold
        # refresh (weekly DQ run after the load).
        dq_ts = query_all(wh, "SELECT MAX(log_ts) FROM log.dq_result")[0][0]
        gold_run = str(ref[0][0]).replace("'", "") if ref else None
        gold_ts = ref[0][1] if ref else None
        same_run = query_all(wh, f"SELECT COUNT(*) FROM log.dq_result WHERE run_id = '{gold_run}'")[0][0] if gold_run else 0
        check(
            "dq_results_for_latest_gold",
            same_run > 0 or (dq_ts is not None and gold_ts is not None and dq_ts >= gold_ts),
            f"DQ rows for gold run {gold_run}: {same_run}; latest DQ run={dq_ts}, latest gold refresh={gold_ts}",
        )

        # Single budget book per portfolio (BR-04 / #66 / #79)
        extra_budget_books = query_all(
            wh,
            "SELECT portfolio_id, COUNT(*) FROM config.portfolio_book "
            "WHERE amount_type = 'Budget' GROUP BY portfolio_id HAVING COUNT(*) > 1",
        )
        check(
            "config_single_budget_book",
            len(extra_budget_books) == 0,
            f"portfolios with >1 budget book: {extra_budget_books}",
        )

        # Enabled portfolios present in config
        en_ports = [r[0] for r in query_all(wh, "SELECT portfolio_id FROM config.portfolio WHERE enabled = 1 ORDER BY 1")]
        check("config_portfolios_enabled", len(en_ports) >= 3, f"enabled={en_ports}")
    finally:
        wh.close()

    # 2. LH_Gold data tests
    lg = connect_sql(wh_ep, "LH_Gold", sql_token)
    try:
        for dim in CORE_DIMS:
            cnt = query_all(lg, f"SELECT COUNT(*) FROM dbo.{dim}")[0][0]
            check(f"dim_nonempty:{dim}", cnt > 0, f"rows={cnt}")

        for fact, grain in FACT_GRAINS.items():
            cnt = query_all(lg, f"SELECT COUNT(*) FROM dbo.{fact}")[0][0]
            check(f"fact_nonempty:{fact}", cnt > 0, f"rows={cnt}")

            dups = query_all(
                lg,
                f"SELECT COUNT(*) FROM (SELECT {grain} FROM dbo.{fact} GROUP BY {grain} HAVING COUNT(*) > 1) d",
            )[0][0]
            check(f"fact_grain_unique:{fact}", dups == 0, f"duplicate_groups={dups}")

        # No cash books (BR-03)
        cash_rows = query_all(
            lg,
            "SELECT COUNT(*) FROM dbo.factfinancial f "
            "JOIN dbo.dimbook b ON b.BookKey = f.BookKey "
            "WHERE b.IsCashBook = 1 OR LOWER(b.Book) = 'cash'",
        )[0][0]
        check("br03_no_cash_books", cash_rows == 0, f"cash_rows={cash_rows}")

        # One budget row per portfolio, property, account, month (GD-10 / #66)
        extra_budget = query_all(
            lg,
            "SELECT COUNT(*) FROM ("
            "SELECT PortfolioKey, PropertyKey, AccountKey, MonthKey "
            "FROM dbo.factfinancial WHERE AmountType = 'Budget' "
            "GROUP BY PortfolioKey, PropertyKey, AccountKey, MonthKey HAVING COUNT(*) > 1"
            ") x",
        )[0][0]
        check("gd10_single_budget_row", extra_budget == 0, f"extra_budget_groups={extra_budget}")

        # Every enabled portfolio has rows in FactFinancial
        ports_in_fact = [
            r[0]
            for r in query_all(
                lg,
                "SELECT DISTINCT p.PortfolioCode FROM dbo.factfinancial f "
                "JOIN dbo.dimportfolio p ON p.PortfolioKey = f.PortfolioKey "
                "WHERE p.PortfolioCode <> 'UNKNOWN' ORDER BY 1",
            )
        ]
        missing = sorted(set(en_ports) - set(ports_in_fact))
        check("all_portfolios_in_factfinancial", len(missing) == 0, f"present={ports_in_fact}, missing={missing}")
    finally:
        lg.close()

    # 3. Semantic model / app smoke test
    if not args.skip_dax:
        pbi_token = get_token("https://analysis.windows.net/powerbi/api")
        ok, detail = dax_smoke_test(ws_id, sm_id, pbi_token)
        if not ok and detail.startswith("HTTP 401"):
            # A service principal can't run DAX on a model with row-level security (Microsoft limitation):
            # check the model instead. shortcut: no DAX in CI on RLS models; run the DAX check as a signed-in user.
            ok, detail = model_health_check(ws_id, sm_id, pbi_token)
        check("semantic_model_smoke_test", ok, detail)

    if args.simulate_fail:
        check("simulated_a9_failure", False, "forced failure (--simulate-fail) to verify promotion block")

    failed = [name for name, ok, _ in results if not ok]
    print(f"\nSummary: {len(results) - len(failed)}/{len(results)} passed, {len(failed)} failed")
    if failed:
        print("BLOCKED:", ", ".join(failed))
        return 1
    print("GATE PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
