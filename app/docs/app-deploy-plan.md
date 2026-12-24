# App deploy from source: plan for Ali (plan only, nothing built yet)

Status 2026-12-21. Rayfin CLI 2.0.0 (`app/package-lock.json`).

## TEST deployed from source (2026-12-21)

- Deployed by hand with `rayfin up` to item `kw-portfolio-app` (49bc7d73) in SIMLAB-KWR-HARD-T01-TEST,
  https://polar-cove-e1415e732e-centralus.webapp.fabricapps.net
- Checked: TEST banner; queries go to the TEST AppBackend; R-1 Total revenue YTD Oct 2026 matches DAX on
  TEST's SM_KW_Portfolio (9552d20c), which differs from DEV (DEV has portfolio D since Dec 19).
- Until (b) below is done: **no Update all in TEST** (it would put the DEV zip back).

What we learned from that deploy:
- The first `rayfin up` to an item that exists but wasn't deployed from this checkout stops with
  "already exists ... but this project has not been deployed there before". In an interactive terminal
  you confirm the reuse; otherwise only `--yes` gets past it. A CI runner has no
  `.deployments.json`, so **every CI run hits this**: the workflow needs `--yes`. Keep the capacity check
  in mind (see Notes): `--yes` also accepts a capacity assignment or trial.
- `rayfin up` rewrites `rayfin/rayfin.yml`: it adds the hosting URL and drops comments. Restore the file before
  committing (`git restore app/rayfin/rayfin.yml`); on a runner it doesn't matter.
- The CLI's licence check failed once with no details and passed on the retry: let the deploy step retry once.
- Back to DEV on a laptop: `node scripts/use-env.mjs dev`, then
  `npx rayfin up switch --workspace-id e1d71b26-153a-4bee-b3dc-268e88b35967`. Without the switch,
  `rayfin/.env` has no DEV deployment values and the registry still marks TEST as active.

## What went wrong, in one line

`fabric/kw-portfolio-app.AppBackend/frontend/static-app.zip` was committed from the DEV workspace
(commit dc33c7a). The bundle has DEV's workspace id, AppBackend URL, publishable key and label compiled in
(`src/lib/rayfin-client.ts` and `src/services/rayfin-auth.service.ts` read `VITE_*` at build time),
so Bind ids can't fix it and TEST signs in against DEV. The only fix is to **build per environment**.

## Already done in app/ (feature/app)

- `rayfin/rayfin.yml` (no environment-specific values): connector `kwmodel` uses `${KW_WORKSPACE_ID}` / `${SM_KW_PORTFOLIO_ID}` (no defaults,
  so a missing value fails the deploy instead of falling back to DEV). The DEV hosting URL is no longer
  listed: `rayfin up` adds each environment's own hosting URL when it deploys.
- `rayfin/environments/{dev,test,prod}.vars`: ids only, committed. `node scripts/use-env.mjs <env>` writes
  them into `rayfin/.env` and drops deployment values that belong to another workspace.
  Needed because `rayfin up` builds from `rayfin/.env` only: it regenerates `.env.local` from it
  whatever `--env-file` says.
- Banner (`src/lib/kw/env.ts`): label from `RAYFIN_PUBLIC_APP_ENV`. The workspace id is only a check:
  unknown id, missing label or label/workspace mismatch shows a red **UNKNOWN** stripe, never DEV.
- Data agent (`KW_DATA_AGENT_ID`, `RAYFIN_PUBLIC_DATA_AGENT`): TEST and PROD start with the data agent off
  and a placeholder id. To switch the data agent on in TEST or PROD, set `KW_DATA_AGENT_ID` to the
  published data agent's item id and `RAYFIN_PUBLIC_DATA_AGENT=on` in `rayfin/environments/<env>.vars`.
  Then run `node scripts/use-env.mjs <env>` and deploy as usual.

## (a) `.github/workflows/app-deploy.yml`

Trigger: push to `test` or `main` with changes under `app/**` (and the workflow file), plus a manual
run with a ref (rollback). Each branch deploys only its own environment:

| Branch | GitHub environment | Workspace | Approval |
|---|---|---|---|
| `test` | `test` | SIMLAB-KWR-HARD-T01-TEST | required reviewer (your call) |
| `main` | `prod` | SIMLAB-KWR-HARD-T01-PROD | required reviewer (already on `prod`) |

DEV stays a manual `rayfin up` from a laptop (feature work), as today.

Draft:

```yaml
name: App deploy
on:
  push:
    branches: [test, main]
    paths: ["app/**", ".github/workflows/app-deploy.yml"]
  workflow_dispatch:
    inputs:
      ref: { description: "Tag or commit to deploy (rollback). Empty = branch head.", required: false, default: "" }

permissions:
  id-token: write   # only for option 2 below
  contents: read

concurrency:
  group: app-deploy-${{ github.ref_name }}
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: ${{ github.ref_name == 'main' && 'prod' || 'test' }}
    defaults: { run: { working-directory: app } }
    env:
      APP_ENV: ${{ github.ref_name == 'main' && 'prod' || 'test' }}
    steps:
      - uses: actions/checkout@v4
        with: { ref: "${{ inputs.ref || github.sha }}" }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm, cache-dependency-path: app/package-lock.json }
      - run: npm ci
      - run: npm run typecheck && npm run lint && npm test
      - name: Point rayfin/.env at this environment
        run: |
          node scripts/use-env.mjs "$APP_ENV"
          grep -q "^KW_WORKSPACE_ID=${{ vars.FABRIC_WORKSPACE_ID }}$" rayfin/.env \
            || { echo "vars file and GitHub environment disagree"; exit 1; }
      # Sign-in: see below (option 1 or 2)
      - name: Capacity check (fail before --yes could assign one or start a trial)
        run: echo "check vars.FABRIC_WORKSPACE_ID has capacity ${{ vars.FABRIC_CAPACITY_ID }} via the Fabric API; exit 1 if not"
      - name: Deploy (one retry for the flaky licence check)
        run: |
          npx rayfin up --workspace-id "${{ vars.FABRIC_WORKSPACE_ID }}" --yes --encryption-fallback-enabled \
            || { sleep 30; npx rayfin up --workspace-id "${{ vars.FABRIC_WORKSPACE_ID }}" --yes --encryption-fallback-enabled; }
      - name: Guard - no DEV ids in the bundle
        run: |
          ! grep -rl -e e1d71b26-153a-4bee-b3dc-268e88b35967 -e 30f20362-394f-48ab-a516-cefa8816f8ed dist
```

Notes:
- No `.deployments.json` on the runner: `rayfin up` finds the item by name (`kw-portfolio-app`) in the
  workspace and reuses it ("Create or reuse" in the dry run).
- `rayfin up` edits `rayfin/rayfin.yml` on the runner (adds the hosting URL). Not committed, no effect.
- `--yes` is needed (see above), and it also accepts a capacity assignment or a trial. Hence the capacity
  check step before the deploy: the TEST and PROD workspaces have capacity b21ffb95 today.

### How the workflow signs in (checked against the CLI code, not run: no service principal here)

1. **Service principal with a client secret: supported.**
   `rayfin login --service-principal -u <client-id> -p <secret> -t <tenant>` (CLI 2.0.0). It saves the
   secret in `~/.rayfin` (on Linux runners only with `--encryption-fallback-enabled`); the runner is
   thrown away after the job. Needs a GitHub environment **secret** per environment. No certificate and
   no OIDC option in `rayfin login`.
2. **OIDC (federated, no secret), like fabric-deploy.yml: possible but not proven.**
   The CLI accepts a ready token in `RAYFIN_TOKEN` and uses it as-is for every call:
   `azure/login@v2` (federated) → `az account get-access-token --scope https://api.fabric.microsoft.com/.default`
   → `RAYFIN_TOKEN`. Risk: one token, one audience. If any `up` step (static upload to the
   AppBackend endpoint, connector apply) needs another audience, it fails. Try once with a manual run
   to TEST before relying on it.

Recommendation: try option 2 first (same identity and no secret, like the Fabric deploy). Fall back to option 1.

Either way the deploying identity needs:
- Contributor (or higher) on the TEST and PROD workspaces.
- The tenant setting "Service principals can use Fabric APIs".

It does **not** need read access to SM_KW_Portfolio for the data: the connector is `delegated`, so
users query the model as themselves.

Takeover: the TEST item was created by Git sync and was last deployed by a person. If `rayfin up`
reports that the app runs as another identity, it stops. `--yes` doesn't override that, only
`--allow-takeover` does. Do the first CI deploy as a manual run and decide then.

## (b) Remove the AppBackend from Git

1. PR on `dev`: `git rm -r fabric/kw-portfolio-app.AppBackend`.
2. `bindings.yml` → `exclude_folders`: add `kw-portfolio-app.AppBackend`. If someone commits it from the
   DEV workspace again, Bind ids still strips it from `test` and `main`.
3. Promote dev → test → main as usual.

**Check before step 1:** in Fabric Git integration, an item that was synced and is then removed from
the branch is **deleted from the workspace on the next Update all**:
- TEST: Update all deletes `kw-portfolio-app` (49bc7d73), the item created by Git. The next `rayfin up`
  to TEST creates a new item, with a new id and URL. Fine for TEST.
- DEV: Update all after the PR would delete the DEV app item (30f20362, the one we use every day).
  Either accept a re-deploy (new URL), or don't run Update all in DEV until that change is the only
  incoming one, then re-deploy right after.

Please try it once with a throwaway AppBackend to confirm.

Until (b) is done: **no Update all in TEST**. It would put the DEV zip back over the `rayfin up` deploy.

## Optional hardening (later)

`rayfin up` also writes `public/rayfin.config.json` (endpoint, key, workspace, item) into the bundle, and
the SDK's `loadRayfinConfig()` can read it at runtime instead of the baked `VITE_*` values. The app
doesn't use it yet. Switching would make a copied bundle talk to its own workspace's backend.
