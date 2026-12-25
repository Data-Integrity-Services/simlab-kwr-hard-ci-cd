#!/usr/bin/env node
/**
 * Point rayfin/.env at one environment before `rayfin up` (or `rayfin dev`).
 *
 *   node scripts/use-env.mjs <dev|test|prod>
 *
 * Copies the keys in rayfin/environments/<env>.vars into rayfin/.env:
 *   RAYFIN_PUBLIC_APP_ENV     banner label, built into the bundle (src/lib/kw/env.ts)
 *   KW_WORKSPACE_ID           target workspace; also the kwmodel connector's workspaceId in rayfin.yml
 *   SM_KW_PORTFOLIO_ID        the kwmodel connector's itemId in rayfin.yml
 *   KW_DATA_AGENT_ID          the kwagent connector's itemId in rayfin.yml
 *   RAYFIN_PUBLIC_DATA_AGENT  on | off, built into the bundle (src/lib/kw/env.ts)
 *
 * `rayfin up` builds from rayfin/.env only (it regenerates .env.local from it, whatever --env-file
 * says), so this file has to hold the target environment's values before the deploy.
 * If rayfin/.env still has deployment values (API URL, publishable key, item id) for another
 * workspace, they are removed: `rayfin up` writes the right ones, and nothing from another
 * environment can end up in the bundle. Other lines are kept.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENVS = ['dev', 'test', 'prod'];
const REQUIRED = [
    'RAYFIN_PUBLIC_APP_ENV',
    'KW_WORKSPACE_ID',
    'SM_KW_PORTFOLIO_ID',
    'KW_DATA_AGENT_ID',
    'RAYFIN_PUBLIC_DATA_AGENT',
];
const ZERO_ID = '00000000-0000-0000-0000-000000000000';
// Same list as DEPLOYMENT_PUBLIC_ENV_KEYS in @microsoft/rayfin-tools-common.
const DEPLOYMENT_KEYS = [
    'RAYFIN_PUBLIC_API_URL',
    'RAYFIN_PUBLIC_PUBLISHABLE_KEY',
    'RAYFIN_PUBLIC_ITEM_ID',
    'RAYFIN_PUBLIC_WORKSPACE_ID',
    'RAYFIN_PUBLIC_TENANT_ID',
    'RAYFIN_PUBLIC_PORTAL_URL',
    'RAYFIN_PUBLIC_FUNCTIONS_URL',
];

export function parseVars(text) {
    const vars = new Map();
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq < 1) continue;
        vars.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
    }
    return vars;
}

/** Returns the new rayfin/.env text and the deployment keys it dropped. */
export function applyEnv(envText, vars) {
    const current = parseVars(envText);
    const target = vars.get('KW_WORKSPACE_ID').toLowerCase();
    const deployedTo = (current.get('RAYFIN_PUBLIC_WORKSPACE_ID') ?? '').toLowerCase();
    const drop = deployedTo && deployedTo !== target ? new Set(DEPLOYMENT_KEYS) : new Set();
    const dropped = [];
    const seen = new Set();
    const lines = [];
    for (const raw of envText.split(/\r?\n/)) {
        const key = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw)?.[1];
        if (key && drop.has(key)) {
            dropped.push(key);
            continue;
        }
        if (key && vars.has(key)) {
            lines.push(`${key}=${vars.get(key)}`);
            seen.add(key);
            continue;
        }
        lines.push(raw);
    }
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    for (const [key, value] of vars) if (!seen.has(key)) lines.push(`${key}=${value}`);
    return { text: `${lines.join('\n')}\n`, dropped };
}

export function validateVars(env, vars) {
    const missing = REQUIRED.filter((k) => !vars.get(k));
    if (missing.length) {
        return `rayfin/environments/${env}.vars is missing ${missing.join(', ')}`;
    }
    if (vars.get('RAYFIN_PUBLIC_APP_ENV').toLowerCase() !== env) {
        return `rayfin/environments/${env}.vars has RAYFIN_PUBLIC_APP_ENV=${vars.get('RAYFIN_PUBLIC_APP_ENV')}`;
    }
    const dataAgent = vars.get('RAYFIN_PUBLIC_DATA_AGENT');
    if (dataAgent !== 'on' && dataAgent !== 'off') {
        return `rayfin/environments/${env}.vars has RAYFIN_PUBLIC_DATA_AGENT=${dataAgent} (must be on or off)`;
    }
    if (dataAgent === 'on' && vars.get('KW_DATA_AGENT_ID').toLowerCase() === ZERO_ID) {
        return `rayfin/environments/${env}.vars has RAYFIN_PUBLIC_DATA_AGENT=on with placeholder KW_DATA_AGENT_ID (${ZERO_ID})`;
    }
    return null;
}

function main() {
    const env = (process.argv[2] ?? '').toLowerCase();
    if (!ENVS.includes(env)) {
        console.error(`Usage: node scripts/use-env.mjs <${ENVS.join('|')}>`);
        process.exit(2);
    }
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const vars = parseVars(readFileSync(resolve(root, 'rayfin', 'environments', `${env}.vars`), 'utf8'));
    const err = validateVars(env, vars);
    if (err) {
        console.error(err);
        process.exit(1);
    }
    const envPath = resolve(root, 'rayfin', '.env');
    const before = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
    const { text, dropped } = applyEnv(before, vars);
    writeFileSync(envPath, text, 'utf8');
    console.log(`rayfin/.env now targets ${vars.get('RAYFIN_PUBLIC_APP_ENV')} (workspace ${vars.get('KW_WORKSPACE_ID')}, model ${vars.get('SM_KW_PORTFOLIO_ID')}, data agent ${vars.get('RAYFIN_PUBLIC_DATA_AGENT')} (${vars.get('KW_DATA_AGENT_ID')})).`);
    if (dropped.length) {
        console.log(`Removed deployment values for another workspace: ${dropped.join(', ')}. \`rayfin up\` writes the new ones.`);
        console.log(`If this environment was deployed from here before, restore its values and make it the active deployment: npx rayfin up switch --workspace-id ${vars.get('KW_WORKSPACE_ID')}`);
    }
    console.log(`Deploy: npx rayfin up --workspace-id ${vars.get('KW_WORKSPACE_ID')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
