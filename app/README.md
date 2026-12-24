# KW Portfolio app (Fabric Apps / Rayfin)

A React data app for the KW portfolio scenario. It reads the semantic model
**SM_KW_Portfolio** in the Fabric workspace **SIMLAB-KWR-HARD-T01-DEV** through the
`kwmodel` connector. The full plan is in `app_plan.md`, which sits outside this repo.

| Page | Status |
|---|---|
| R-1 Portfolio dashboard: KPI cards for revenue, opex, NOI and NOI margin vs budget, plus a 13-month NOI vs budget trend | built |
| R-2 Income statement: kw_is tree lines by section with totals, NOI, below the line after NOI (own total, not part of NOI), unmapped accounts; lines expand to accounts | built |
| R-3 Property comparison: NOI variance by property, ranked by amount (worst first, toggle); click a bar or row to open R-2 for that property | built |
| R-4 Trend: 24 months, trailing-12 NOI vs budget and month-by-month NOI vs budget | built |
| R-5 Occupancy: physical occupancy % and leased % (residential, BR-16/17) by property and unit type, 13-month trend | built |
| R-6 Leasing and trade-out: new leases, renewals, trade-out % new / renewal / blended, band exceptions (BR-18) | built |
| R-7 Arrears: month end only (BR-19); age buckets for current and former tenants, prepays separately, arrears per unit | built |
| R-8 Data trust: Green / Amber / Red per portfolio with reasons (T2), last load, Gold age, last closed period, DQ rules (GD-06 as info), unmapped amount, open incidents | built |
| Vacancy outlook (IMP-33): vacancy risk %, units and rent at risk, renewals secured for the 3 calendar months after the reporting month; by property (click for its leases), month and unit type | built |

Notes:
- Every number on R-1 to R-7 comes from a model measure (BI-03, model v8): R-5 and R-6 use the
  MTD/YTD/T12/ITD versions of the occupancy and leasing measures, R-7 the four age-bucket measures.
  Queries only filter (portfolio, property, month); they define no measures of their own.
- ITD (inception to date) runs from the model's `[First month with actuals]` to the selected month (needs model v8).
  It has no last year, so the app does not ask for one. Financials start in Dec 2023, occupancy and leasing in Dec 2024.
- Each page shows only the filters it uses (`PAGE_FILTERS` in `constants.ts`): all four on Dashboard, Income statement,
  Occupancy and Leasing; no Property on Property comparison and Data trust; no Period on Trend, Arrears, Data trust and
  Vacancy outlook; no Month on Vacancy outlook, which always uses the reporting month (IMP-69). A hidden filter keeps its value for the next page.
- "Export" on every chart and table card saves CSV or Excel of what the card shows, from the data already loaded: no extra
  query, so RLS applies. Line 1 has the filters, line 2 the column names, then unrounded numbers. The file name is
  `page_card_portfolio_period_month`, without the period on pages that have none, and with `Monthly` for charts of single months.
- "Export to Excel" on Vacancy outlook (IMP-69) saves the whole page: a sheet per chart and one with the leases of every
  property in the filters, each with a total row from the model. The leases are asked for on the click, as the signed-in user.
- "Ask AI" on every card (not on Data trust) and the page "Ask the data" send questions to the Fabric data agent `DA_KW_Portfolio`, as the
  signed-in user, so RLS applies (IMP-71). `RAYFIN_PUBLIC_DATA_AGENT` in `rayfin/environments/<env>.vars` switches it: on in DEV, off in TEST and PROD.
  Chats are kept in the browser's session storage per user: they stay after a reload and are gone when the tab is closed.
- R-8 reads the trust snapshot (`log.usp_trust_snapshot` in WH_Config, through LH_Gold shortcuts; model v5).
  The status is worked out in the model when the page loads; the snapshot is only as fresh as its last run.
- Vacancy outlook reads model v6. Colours use On notice % only (red above 7%, amber above 5.5%).
  Gold has no renewal data after the last loaded month, so those leases show as "not known yet" and still
  count in Vacancy risk %. For past months, renewals include what was recorded later.
- Trend charts note when the number of reporting properties changes (inactive properties stop
  after their last closed month), because the totals are then not like-for-like.

## Rule: the app item is never committed from the workspace

The app's Fabric item (the Rayfin app backend that `rayfin dev` and `rayfin up`
create in the workspace) **must never be committed to Git from the workspace**.

- SIMLAB-KWR-HARD-T01-DEV is Git-connected to branch `dev`, folder `/fabric`.
  In the workspace's **Source control** panel, always **untick the app item**
  before you commit anything else. Never use "Commit all".
- The app's source of truth is this `app/` folder. It changes only through pull requests.
- Reviewers: reject any PR that adds or changes a folder like `fabric/*.AppBackend/`
  or another item for this app under `fabric/`.
- Why: `fabric-deploy.yml` and `deploy_fabric.py` deploy what is under `fabric/`, and they
  don't know this item type. A committed app item would be pushed to TEST and PROD outside
  the app's own release steps, or it would break the deploy.

## Security

- The connector uses **delegated** auth. Every query runs as the signed-in user, so the
  model's RLS roles (Portfolio_A, Portfolio_B, Portfolio_C, AllPortfolios) decide which data
  that user sees. Users need **Read** and **Build** on SM_KW_Portfolio.
- The filters in the app are the user's own choices. They are not a security boundary.
- No secrets in the repo: `rayfin/.env*` is ignored, except `rayfin/.env.example`, which
  holds placeholders only.

## Setup

Requirements: Node.js 22 and access to the DEV workspace.

```powershell
cd app
npm ci
npx rayfin login
```

> `npm run dev` only runs `rayfin env` and Vite; it needs `rayfin/.env`, which `rayfin dev`
> or `rayfin up` write. `rayfin dev` **creates the app item in the DEV workspace** on first
> use, but connectors are cloud-only, so **a local run cannot query SM_KW_Portfolio**. To
> test pages against the model, deploy with `node scripts/use-env.mjs <dev|test|prod>` then `npx rayfin up --workspace-id <that id>` (see docs/app-deploy-plan.md)
> (try `--dry-run` first). Agree either with the team first, and never commit the app item
> from the workspace (see the rule above).

## Checks (no Fabric connection needed)

These are the checks the planned PR workflow (IMP-12, `app-ci.yml`) runs:

```powershell
npm run lint
npm run typecheck
npm test
npm run build:ci
```

`build:ci` is `tsc -b && vite build` without the `prebuild` hook (`rayfin env`), so it runs
in CI with no sign-in. `npm run validate:visual` runs the query factories against the
live model, so it is not part of CI. The charts are tested with synthetic
numbers instead: `src/lib/kw/chart-data.spec.ts` checks that each chart draws the values of its query
result, and `src/components/kw/chart-render.spec.tsx` draws the shared charts.

## Where things are

| Path | What |
|---|---|
| `rayfin/rayfin.yml` | App definition: Fabric auth, static hosting, the `kwmodel` connector (delegated) |
| `src/lib/kw/dax.ts` | All DAX: shared filters (`TREATAS`), filter lists, R-1 queries. Only model measures are used |
| `src/lib/kw/filters.tsx` | Shared filters: portfolio, property, month (defaults to `[Reporting month]`) and period MTD/YTD/T12/ITD |
| `src/lib/kw/export.ts`, `export-xlsx.ts` | Export: file name, filter line, CSV and Excel. The Excel part and its library (`write-excel-file`) load only when used |
| `src/lib/kw/env.ts` | Environment banner: DEV amber, TEST purple, UNKNOWN red, PROD none. Label from `RAYFIN_PUBLIC_APP_ENV`; the workspace id is only a check (unknown or mismatched = UNKNOWN) |
| `src/lib/kw/r1-visuals.ts` | R-1 data shaping |
| `src/lib/kw/brand.ts` | Brand: name, logo slot and colours. The only file to change for a rebrand |
| `src/lib/kw/constants.ts` | Keys, labels, colours and limits used by pages, components and charts |
| `src/lib/kw/chart-style.ts` | The one shared chart style: gradients, rounded corners, grid, animation, axis ticks |
| `src/lib/kw/chart-data.ts` | What each chart draws: series and re-shaped query results, no calculations (BI-03) |
| `src/components/kw/` | Shared parts: app shell, filter bar, page header, KPI cards, table, and the shared charts (shadcn charts, Recharts): `month-chart`, `rank-bars`, `stacked-bars`, `gauge`, `sparkline`, `chart-tip` |
| `src/components/kw/<page>/` | One folder per page: `data.ts` (queries and shaping) and its cards, charts and tables |
| `src/components/ui/` | shadcn components only |
| `src/pages/` | One file per page. It only composes components from `src/components/kw/` |
| `src/lib/kw/statement.ts`, `comparison.ts`, `vacancy.ts`, `operations.ts` | Pure data shaping (unit tested) |
| `.agents/`, `AGENTS.md` | Guidance from the Fabric Apps template, for coding agents |

The R-1 page uses the period measures added to SM_KW_Portfolio in v3, for example
`[NOI YTD]`, `[NOI budget YTD]`, `[NOI variance % YTD]`, `[NOI favourable flag YTD]` and
`[Total revenue variance % T12]`. The app shows "measure not found" errors until those
measures are in the model.

The project was scaffolded from `@microsoft/create-rayfin` 2.1.0, template `dataapp`,
which pins `@microsoft/rayfin` 2.0.0. See `LICENSE` (MIT, from the template).
