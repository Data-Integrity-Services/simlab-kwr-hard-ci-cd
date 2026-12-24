# Handover: KW Portfolio app and SM_KW_Portfolio

State on 24 Dec 2026. **Nothing below is pushed yet**: both branches exist only on the Mac they were made on.

## Done today

| What | Where | State |
|---|---|---|
| Model v8: 39 new measures (32 ITD, 6 NOI margin vs last year, `[DQ rule results]`), 266 in total | SM_KW_Portfolio in SIMLAB-KWR-HARD-T01-DEV | Live; checked against SQL on LH_Gold, all equal |
| Model v8 for Git, additions only | `feature/model-v8`, 1 commit on `origin/dev` `4f97f17` | Ready to push |
| ITD, hidden filters, export, IMP-69 | `feature/app-itd-export` | Ready to replay on `dev` |
| App at commit `4c5bab2` | DEV app, https://broad-lake-d3f4c362b3-centralus.webapp.fabricapps.net | Deployed by hand with `rayfin up` |

### Commits

`feature/model-v8`
- `bbe8732` SM_KW_Portfolio v8 (IMP-xx)

`feature/app-itd-export`, newest last
- `520e1b6` ITD next to MTD / YTD / T12, NOI margin vs last year (IMP-xx)
- `08332d6` Each page shows only the filters it uses
- `629b633` CSV and Excel export on every chart and table card (IMP-yy)
- `63efb09` NOI margin change that rounds to zero is neutral; README
- `04f21d1` IMP-69: Vacancy outlook always uses the reporting month
- `4c5bab2` IMP-69: Export to Excel for the whole Vacancy outlook page (the deployed version)
- then the commit with this file

Below these are 26 older app commits (`8874f03` to `3c27d0d`) that are not on GitHub either.
The commit IDs change when the ticket numbers are filled in and again at the replay.

### Checked
- Typecheck, lint, 336 tests and the build pass.
- All 9 pages (at `63efb09`; Vacancy outlook again at `4c5bab2`) with live DEV data at 1280, 1440 and 1920 px, in a local test copy: no page errors, no sideways scrolling.
- Every CSV export equals its Excel twin. The totals in the Vacancy outlook file equal the page.

### Not checked yet: the deployed app, after sign-in
- [ ] The banner shows `4c5bab2`.
- [ ] Dashboard, all portfolios, Oct 2026, ITD: revenue $599.3M, NOI $367.8M.
- [ ] Exports download at the app link **and inside the Fabric portal** (the portal's frame may block downloads).
- [ ] The first page loads in under 3 s.

## What is left

1. **Ticket numbers**: replace `IMP-xx` (ITD and model v8) and `IMP-yy` (export) in the commit messages and in this file.
2. **Push and PR for the model** (`feature/model-v8` to `dev`), merged first.
3. **RLS filter gap in live DEV (security).** `dev` limits the role `Dynamic_Portfolio_RLS` to the user's own row in
   `UserPortfolioAccess`; the live DEV model does not have that filter. It comes in when DEV takes the Git version of the model.
4. **Replay the app on `origin/dev`**, not a merge: the branch comes from `test`, and a merge would bring TEST workspace IDs into `fabric/`.
5. **Push and PR for the app.** Until it is merged, any push to `dev` that changes `app/` deploys the older app over this one.
   **Merging it deploys to DEV automatically.** A person deployed last, so that run may need the repository variable
   `RAYFIN_ALLOW_TAKEOVER=true`. Agree it with Ali, and remove it afterwards.
6. **29 npm vulnerabilities** (2 critical, 9 high, 16 moderate, 2 low), all but one in development tools. The critical ones are
   `vite` (its development server, so do not expose `npm run dev` to a network) and `cross-spawn`.
   On a copy, `npm audit fix` left 13 (6 high, 7 moderate) and no critical ones; the checks were not run on that result.

## Next commands

Steps 1 and 4 (the Git commands) were tried in a throwaway clone: no conflicts. Not run yet: the pushes, the DEV panel,
and the npm checks after the replay and after `npm audit fix`. Run from the repo root, Node 22 (`. ~/.nvm/nvm.sh`).

### 1. Ticket numbers
Set the two real numbers first. This changes messages only.
```sh
ITD=IMP-__   # ITD and model v8
EXP=IMP-__   # export
git status --short        # must be empty
git switch feature/app-itd-export
git rebase --exec "git log -1 --format=%B | sed 's/IMP-xx/$ITD/; s/IMP-yy/$EXP/' | git commit -q --amend -F -" 3c27d0d
git switch feature/model-v8
git rebase --exec "git log -1 --format=%B | sed 's/IMP-xx/$ITD/' | git commit -q --amend -F -" 4f97f17
```

### 2. Model PR
```sh
git fetch origin
git diff --stat origin/dev...feature/model-v8     # 4 files, 488 insertions, 0 deletions
git push -u origin feature/model-v8
```
PR: https://github.com/Data-Integrity-Services/simlab-kwr-hard-ci-cd/compare/dev...feature/model-v8?expand=1

### 3. After the model PR is merged: DEV workspace, Source control
- Look through the list of incoming changes first: an update can cover more items than the model.
- For the conflict on SM_KW_Portfolio take the **Git (incoming)** version. Never tick the app item `kw-portfolio-app`.
- Check that the filter is live (read-only, from the `fabric-tools` folder, after `az login`):
```sh
python3 scripts/backup_kwr_model.py model_backup/SM_KW_Portfolio_after_git
grep "tablePermission UserPortfolioAccess" model_backup/SM_KW_Portfolio_after_git/definition/roles/Dynamic_Portfolio_RLS.tmdl
```
- It must print one line and the backup must report 29 parts. Also check that the role still has its members.

### 4. Replay the app on dev
```sh
git fetch origin
git diff --stat ecfa6c7 origin/dev -- app         # only app/.gitkeep; anything else: stop and look
git switch feature/app-itd-export
git rebase --no-update-refs --onto origin/dev ecfa6c7
git diff --name-only origin/dev HEAD | grep -v '^app/'   # must print nothing
cd app && npm ci && npm run typecheck && npm run lint && npm test && npm run build:ci && cd ..
```
If the rebase stops on a conflict: `git rebase --abort`, nothing is lost.

### 5. App PR
```sh
git push -u origin feature/app-itd-export
```
PR: https://github.com/Data-Integrity-Services/simlab-kwr-hard-ci-cd/compare/dev...feature/app-itd-export?expand=1

### 6. npm vulnerabilities, on their own branch after the app PR
```sh
git fetch origin && git switch -c feature/npm-audit origin/dev
cd app && npm ci && npm audit fix
npm run typecheck && npm run lint && npm test && npm run build:ci
```

### Deploying to DEV by hand again, if needed
```sh
cd app
node scripts/use-env.mjs dev
npx rayfin up --workspace-id e1d71b26-153a-4bee-b3dc-268e88b35967 --dry-run
npx rayfin up --workspace-id e1d71b26-153a-4bee-b3dc-268e88b35967   # stop if it asks to take over the identity
git restore rayfin/rayfin.yml
```

## Good to know
- **Do not push tags.** `backup/before-noreply` is local only and holds the commits with the old author address.
- `stash@{0}` (W1 incident SQL, LH_Gold shortcuts) is from before this work and was left alone.
- Model backups are in `fabric-tools/model_backup`: `SM_KW_Portfolio_2026-12-24_before_v8` (the way back) and `_after_v8`.
- Reporting months differ: with all portfolios it is Oct 2026, for Cascade (D) Dec 2026. Vacancy outlook follows that (BR-11).
- Financials start in Dec 2023, occupancy and leasing in Dec 2024, so ITD covers fewer months on those two pages.

---

# History: 17 to 22 December 2026

The earlier progress notes, unchanged. Where they differ from the handover above, the handover is current.

## KW Portfolio app: progress (2026-12-18)

Nothing is running. Model v4 and the matching app build are live in DEV.
R-8: the team decided T1 to T5. The build plan, with every write W1 to W8, is in `app_plan.md` 12.8 to 12.12.
R-8 progress (details in `app_plan.md` 12.13):
- Decided: GD-06 is information only (GD-05 is the only Warning), and `config.incident` starts empty.
- **W1 done** (09:37 UTC, with your yes): 3 tables and 2 procedures in DEV WH_Config. The tables are empty
  and the snapshot hasn't been run.
- GitHub check: no existing log object is hidden by `[Ll]og/`. Only new log files are; that's for Ali.
  - Separately: the live usp_silver_finish and usp_silver_log_failed differ from all branches (edited in
    DEV today 05:28).
  - `main` lacks gold_refresh.windows and gold_run.load_mode.
- W7 dropped (no PL_Trust_Snapshot). **W3 done** (09:43 UTC): 3 trust rows and 5 DQ rows.
- The long-term trigger is a step at the end of PL_Master, for Ali.
  - PL_Master isn't in Git, and in DEV it runs only Bronze and Silver (see app_plan.md 12.14).
- W4 (3 LH_Gold shortcuts) is ready as a dry run. Model v5 is built locally (171 measures).
- **W4 done** (with your yes): 3 shortcuts in LH_Gold (dbo.portfolio_trust, dbo.portfolio_dq_issue,
  cfg.incident). Read through LH_Gold: 3 / 5 / 0 rows.
- W5 is ready: backup `model_backup\SM_KW_Portfolio_2026-12-18_before_v5` (live = v4, 148 measures).
  v5 is rebuilt from it, and the dry run passed (24 files, 8 changed).
- **W5 done** (09:56 UTC, with your yes): model v5 is live (171 measures).
  - The first check found the engine still on v4, so I ran one approved refresh
    (`scripts\refresh_kwr_model.py`, 09:58, Completed).
  - Result: A, B and C are Amber, with the reasons as expected; DQ warnings 1 / 0 / 1, info 1 / 1 / 1.
  - Last closed Oct 2026, properties not closed 2 each; no incidents.
- **R-8 page built** (`src/pages/data-trust.tsx`, `src/lib/kw/trust.ts`, 3 queries in `dax.ts`). Each query was
  run once against the model.
  - Local checks: typecheck and build pass; lint 0 errors / 6 warnings; tests 245 passed.
- R-8 deployed by the user (Friday, rayfin up from PowerShell).
- **2026-12-20: polish batch** (BR-10 no colours below the line, R-3 table width, $ amounts, R-6 legend) deployed with
  rayfin up (first try: network error at the static upload; the retry succeeded). All four checked live.
- **IMP-32 evidence** in `screenshots/IMP-32/` (IMP-32_evidence.md + 4 screenshots).
  - BI-05: pass.
  - BI-06: R-2 to R-4 pass (max 1.75 to 2.11 s cold). R-1 fails: 3.3 to 3.4 s cold, and 14.3 s on the first query of the day.
- **Next:** speed up R-1 cold start (KPI query waits for the reporting month), then re-time R-1.
- **2026-12-22: IMP-33 Vacancy outlook** (branch `feature/imp-33-vacancy-outlook`, from `feature/app-test`; not committed).
  - Model v6 is live in DEV (185 measures, folder "Vacancy outlook"; no refresh was needed). Backup:
    `model_backup\SM_KW_Portfolio_2026-12-22_before_v6`. Checked against SQL for Jun, Oct and Dec 2026.
  - Page: `src/pages/vacancy-outlook.tsx`, `src/lib/kw/vacancy.ts`, 6 queries in `dax.ts`. Look-ahead = 3 calendar months.
    Colours use On notice % only: red above 7%, amber above 5.5%.
  - Checked in a local browser with live DEV data (Oct and Dec 2026, all portfolios and Harbor, bar click to leases).
  - Back-test evidence: `screenshots/IMP-33/IMP-33_evidence.md`.
  - Reporting month: Ridgeline Oct 2026, the other three Dec 2026 (all portfolios = Oct). Renewals are known to
    Dec 2026, so for those three alone Renewal secured % shows "not known yet".
  - Also fixed (`src/lib/kw/names.ts`): blank portfolios are hidden in the filters; properties with the same name
    show as "Name (code)" on R-3 (chart and table) and in the vacancy ranking.
  - RLS was not tested by impersonating a role.
  - **Deployed to DEV** with `rayfin up` (with your yes) and checked live; `rayfin.yml` restored.
  - **Next:** commit and open a PR (your call).
- Committing: WH_Config's .gitignore hides the 3 new log files (`git add -f`).
Nothing has been committed or pushed: the clone is on `feature/app-setup` (from `dev`, head
`136998d`), and its push URL is turned off. All files are saved on disk.

## Done

**Model SM_KW_Portfolio (DEV workspace SIMLAB-KWR-HARD-T01-DEV)**
- v3 sent with your yes: 46 period measures (budget, variance, variance %, favourable flags for
  MTD/YTD/T12, unmapped amount). The live model now has 117 measures.
- Backup: `fabric-tools\model_backup\SM_KW_Portfolio_2026-12-17_before_v3`.
- Checked against SQL: Total revenue budget YTD, NOI variance T12 and Unmapped amount MTD match
  to the cent for every portfolio and the total.

**App item and deploys**
- App item "kw-portfolio-app" (AppBackend, id `30f20362-394f-48ab-a516-cefa8816f8ed`) in DEV.
- URL: https://broad-lake-d3f4c362b3-centralus.webapp.fabricapps.net
- Four `rayfin up` deploys, each with your yes. None asked to assign a capacity or start a trial.
- **Deploy 4 (2026-12-17 23:38)** is the v4 build:
  - R-5 to R-7 read only model measures.
  - K/M amounts have 1 decimal.
  - The 3 layout fixes are in.
- **Checked live at 1440 px:**
  - R-6 and R-7 KPI cards are 3 per row, with no cut-off text.
  - Both R-7 tables fit without scrolling sideways.
  - The R-6/R-7 numbers are unchanged.
  - R-1 shows "+$2.2M vs budget $160.4M", "-$200.4K vs budget $63.0M" and "+$2.4M vs budget $97.3M".
  - Screenshots: `R6_DEV_2026-10_YTD_v2.jpg`, `R7_DEV_2026-10_v2.jpg`, `R7_DEV_2026-10_v2_tables.jpg`.

**Pages, all live in DEV**
- R-1 Portfolio dashboard:
  - KPI cards in short money ($162.5M) with "+$2.36M vs budget $97.3M".
  - Sparklines are the line only; preliminary months are dashed.
  - Note on the trend when the number of reporting properties changes.
- R-2 Income statement:
  - kw_is lines by section, NOI, below the line after NOI ("not part of NOI").
  - Unmapped accounts row; lines expand to their accounts.
- R-3 Property comparison: worst first by NOI variance amount; click to drill to R-2; Back.
- R-4 Trend: 24 months, T12 and monthly NOI vs budget.
- R-5 Occupancy: physical occupancy % and leased %; by property and unit type; 13-month trend.
- R-6 Leasing and trade-out:
  - New leases, renewals, trade-out % new / renewal / blended.
  - Band exceptions; by property; 13-month trend.
- R-7 Arrears, at month end:
  - Age buckets for current and former tenants.
  - Prepays separately; arrears per unit; by property.
- Always light theme; sidebar at the top; DEV banner with version.

**Checks**
- R-1 to R-4: 8 page numbers checked against DAX, all exact.
- R-3 → R-2 drill: same NOI on both pages.
- R-5 to R-7: the page values equal the model query results.
- R-7: the age buckets add up to Total arrears; the 31–90+ buckets equal Past due > 30 days.
- Screenshots of every page: `fabric-tools\screenshots\` (R1 v3, R2 to R7).
- Local checks on the current code:
  - Typecheck and `build:ci` pass.
  - Lint: 0 errors, 6 warnings.
  - Tests: 239 passed.

**Findings**
- *Sparkline drop:* not preliminary months (Oct 2026 is the reporting month). Two inactive
  properties stop reporting after their last closed month (May 2026). From June 2026, 34
  properties report instead of 36, about $0.62M a month less NOI. The 34 active properties are
  steady.
- *Leased % < occupancy %:* expected, as you said. BR-16 counts Notice Unrented as occupied;
  BR-17 does not count it as leased.

## Half-done

1. **Confirm that Gold LeasedDays uses the BR-17 status list.**
   - Found in `fabric/30_Notebooks/Gold/NB_Gold_Seed_Facts.Notebook/notebook-content.py`,
     lines 387–388:
     - `OccupiedDays` = Occupied, Occupied No Notice, Notice Rented, **Notice Unrented**.
     - `LeasedDays` = Occupied, Occupied No Notice, Notice Rented, Vacant Rented Ready,
       Vacant Rented Not Ready. Notice Unrented is **not** included.
   - Matches your description.
   - Silver has 8 status values (`LH_Silver.dbo.fact_unitmeasures`, Type = 'Status', row counts):
     - Occupied No Notice 180,276; Notice Unrented 9,430; Vacant Unrented Ready 8,482;
       Vacant Rented Ready 7,738.
     - Vacant Unrented Not Ready 4,934; Vacant Rented Not Ready 1,063; Occupied 612;
       Notice Rented 469.
   - Every status is handled: the 6 listed above are in at least one list, and the 2
     "Vacant Unrented" statuses are, correctly, in neither (vacant and not leased).
   - Still to do: compare the LeasedDays list with the BR-17 wording; the rule text isn't in
     any file I can read.
2. ~~Small layout fixes~~: done and deployed (see "App item and deploys").

## Next (each needs your go-ahead)

1. **Model v4: SENT with your yes (2026-12-17 23:32) and checked.**
   - The 31 live measures equal the validated query measures, and the 10 SQL values on Gold match.
   - R-5 to R-7 now use only model measures:
     - Period measures for R-5 and R-6; the 4 bucket measures for R-7.
     - No query windows and no query-local measures.
   - The switched queries (Oct 2026, YTD) return exactly the numbers the live pages show.
   - Also in this build:
     - K/M amounts always have 1 decimal, e.g. "+$2.4M" and "-$200.4K".
     - 6-card KPI rows stay 3 per row below 1536 px, so R-6/R-7 titles aren't cut off.
     - R-7's chart and bucket table sit side by side only from 1536 px.
   - Local checks: typecheck and build pass; lint 0 errors / 6 warnings; tests 239 passed.
   - Deployed 23:38 with your yes and checked on the live pages (see "App item and deploys").
   - History below:
   - Backup: `model_backup\SM_KW_Portfolio_2026-12-17_before_v4` (live = v3, 117 measures).
   - v4 = `model_changes\SM_KW_Portfolio_v4` (148 measures).
     - Scripts: `scripts\kwr_measures_v4.py` and `build_kwr_v4.py`.
     - Changed files: FactArrears, FactLeaseActivity, FactUnitOccupancy.
   - Checked as query measures against the live model:
     - The YTD values equal R-5 to R-7 today.
     - 10 values match SQL on Gold.
   - Decided: K/M amounts use 1 decimal; the layout fixes go in the deploy after v4.
   - Original plan, kept for reference:
   - Back up the live v3 model to `model_backup\SM_KW_Portfolio_<date>_before_v4`.
   - Add 4 arrears age-bucket measures (0-30, 31-60, 61-90, over 90), at month end through
     `[_Anchor month]`, as R-7's query-local measures do today.
   - Add MTD/YTD/T12 versions of the occupancy measures (Physical occupancy %, Leased %) and the
     leasing measures:
     - New leases, Renewals.
     - Trade-out % new / renewal / blended.
     - In band, out of band.
   - Fix the descriptions: Leased % should cite BR-17 and Physical occupancy % BR-16.
   - Then: local validation, dry run with `scripts\update_kwr_model.py`, **show you the call and
     wait for your yes**, send, and check against SQL.
   - After that: switch R-5 to R-7 to the new measures (drop the query windows and the
     query-local bucket measures), run all checks, and ask before the next `rayfin up`.
2. **R-8 Data trust plan: written in `app_plan.md` section 12. The team decides T1 to T5 on 2026-12-18; build nothing for R-8 before that.**
   Original brief:
   - Per portfolio: last successful load, last closed period, data-quality status, unmapped
     amount, open incidents.
   - Where to look:
     - `dbo.refresh_info` in LH_Gold (last_refresh_utc, run_id, portfolios).
     - `DimProperty[PropertyLastClosedPeriod]` and `[Reporting month]`.
     - `sys_dq_metrics`.
     - WH_Config log tables (`log.v_portfolio_trust` from the `dev` head commit).
     - `[Unmapped amount]` / `[Unmapped rows]`.
   - Plan how each gets into the model (new tables or views, relationships, RLS by portfolio).
     Write it in `app_plan.md`.

## Open risks to remember

- In DEV's Git panel, SM_KW_Portfolio (v2 + v3) and the app item show as uncommitted.
  "Update all" would undo the model changes.
- Never commit the app item from the workspace (see README).
- Nothing in `app/` is committed yet. Commit and PR to `dev` only when you decide.
- R4 (repo questions for Ali) is still open.
- The Talent v2 round 2 plan in Lab Control is still waiting for your OK.

## Tomorrow (2026-12-18)

1. ~~R-8: the team decides T1 to T5~~: decided. The plan is in `app_plan.md` 12.8 to 12.12.
   - Writes W1 to W6 each need your yes.
   - W7 (hourly snapshot pipeline) is optional.
   - W8 (the snapshot step at the end of the Gold load) waits for Sam.
   - Open: Q1 (GD-06 keeps everything Amber), Q2 (snapshot after Silver loads too), Q3 (`incident_id`).
   - For Sam: the `refresh_info` / `gold_refresh` drift and its empty row.
2. Still open: commit `app/` on `feature/app-setup` and open a PR to `dev` (your call). Answer R4: who commits
   the model from the DEV workspace (it's now v4 there, uncommitted).

## UI feedback (branch `feature/app-ui-feedback`, started 2026-12-22)

1. Code structure: done. Pages only compose; parts are in `src/components/kw/<page>/`, constants in `src/lib/kw/constants.ts`. No visual change (all 9 pages compared at 1440 px).
2. No subheaders: done. The how-to-read text is in an (i) tooltip next to each title (hover, keyboard focus or tap).
3. Full sizing: done. Checked at 1280, 1440 and 1920 px with visible scrollbars: no cut-off columns, no empty strip at the bottom.
4. More visual: done. Charts first, tables below. Income statement has a revenue to NOI waterfall, variance bars per line, and the same period last year (shadcn chart, Recharts).
   - Last year (BI-03): model v7 measures `<name> LY`, `change vs LY` and `change % vs LY` for MTD, YTD and T12 (42 new measures, sent to DEV 2026-12-22, checked against SQL). The app calculates none of it. They are blank when the data (from Dec 2023) does not cover the whole period last year.
   - Properties that share a name now show their code in the Occupancy, Leasing and Arrears tables too.
5. Branding slot: done. Name, logo slot and brand colours are in `src/lib/kw/brand.ts`; text wordmark "KW Portfolio" for now.
6. Property counts on the Portfolio dashboard and Trend use the model measure `[Properties reporting]` (BI-03).

## Final app work (same branch, 2026-12-22)

Every number still comes from model measures (BI-03); the values did not change.

1. Polish: done. Text under titles moved to an (i) on each card; compact KPI cards in one row; "vs last year" on the Dashboard cards (not on NOI margin: the model has no last-year measure for it); the statement table fits from 1280 px; Vacancy outlook and Arrears texts.
2. Charts: done. All charts are shadcn charts (Recharts) with one style in `src/lib/kw/chart-style.ts`; the Vega visuals are gone. New: bubble chart (Property comparison), gauges and the property by month heatmap (Occupancy), donut with tenants toggle (Arrears), shaded preliminary months.
   - One new query: `r5HeatmapQuery`, `[Physical occupancy %]` by property and month.
3. Load time: measured before the deploy with a production build and live DEV queries through a test relay (5 runs). Back to a page: 0.1 to 0.2 s. First visit: 0.9 to 2.7 s, but Dashboard and Occupancy went up to 3.5 s in some runs. An empty query already takes about 0.65 s there, so it was measured again live (below).

**Deployed to DEV 2026-12-22** (build `c31b744`, `rayfin.yml` restored). Live load time at 1440 x 900, All portfolios, Oct 2026, YTD, until the page is complete:

| Page | Cold 1 | Cold 2 | Cold 3 | Max cold | Max warm |
|---|---|---|---|---|---|
| Portfolio dashboard | 2.89 s | 2.79 s | 2.74 s | 2.89 s | 0.09 s |
| Income statement | 1.97 s | 1.66 s | 1.83 s | 1.97 s | 0.16 s |
| Property comparison | 1.82 s | 1.43 s | 1.43 s | 1.82 s | 0.17 s |
| Trend | 1.44 s | 1.76 s | 1.61 s | 1.76 s | 0.10 s |
| Occupancy | 1.45 s | 1.61 s | 1.60 s | 1.61 s | 0.17 s |
| Leasing and trade-out | 2.26 s | 1.50 s | 1.48 s | 2.26 s | 0.21 s |
| Arrears | 1.43 s | 1.89 s | 2.12 s | 2.12 s | 0.12 s |
| Data trust | 1.41 s | 2.18 s | 1.32 s | 2.18 s | 0.06 s |
| Vacancy outlook | 2.50 s | 1.89 s | 1.71 s | 2.50 s | 0.14 s |

- Method as IMP-32 (reload, sign in, clock starts when the app shell shows; other pages from the click, after the Dashboard loaded). Differences: one reload per run for all pages, and the clock stops when the whole page is loaded, not at the first result.
- Model warm-up, counted apart: 16.1 s for the first query after the Gold refresh of 14:14 UTC, and 11.2 s in one more run a few minutes later. In between, Fabric cancelled an Arrears query ("database was evicted to balance the CPU load").

**Found live:**
- Fixed, not deployed: a click in a ranking (`rank-bars.tsx`, Vacancy outlook and Property comparison) opened the last hovered row. Each row now has its own click strip.
- Fixed, not deployed: a failed query stayed on screen until the app was reloaded. Errors are no longer cached (`main.tsx`); `useKwQuery` retries once after 1 s, then the error card shows "Try again", which runs only the failed queries.
- Data: after the load of 2026-12-22 Gold has no December "Expiring" rows for Harbor (portfolio A). `[_Renewal known to]` is still Dec 2026 (from the other portfolios), so Harbor's December leases count as not renewed. Vacancy risk went from 15.1% to 16.1% and renewal secured from 52.1% to 43.6%. The model equals SQL.

**To do in the next model update (v8):** Data trust adds `[DQ errors] + [DQ warnings] + [DQ information]` in the app's query (`r8IssuesQuery`). Add one model measure for the total and use that instead (BI-03). In the same update: a last-year measure for NOI margin, for "vs last year" on the Dashboard card.
