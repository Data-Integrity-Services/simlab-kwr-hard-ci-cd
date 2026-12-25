import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyEnv, parseVars, validateVars } from './use-env.mjs';

const ENVIRONMENTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'rayfin', 'environments');

const TEST_VARS = parseVars([
    'RAYFIN_PUBLIC_APP_ENV=TEST',
    'KW_WORKSPACE_ID=38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60',
    'SM_KW_PORTFOLIO_ID=9552d20c-b378-4b5f-a480-01aa24f99c27',
    'KW_DATA_AGENT_ID=00000000-0000-0000-0000-000000000000',
    'RAYFIN_PUBLIC_DATA_AGENT=off',
].join('\n'));

const DEV_VARS = parseVars([
    'RAYFIN_PUBLIC_APP_ENV=DEV',
    'KW_WORKSPACE_ID=e1d71b26-153a-4bee-b3dc-268e88b35967',
    'SM_KW_PORTFOLIO_ID=bc5cdfa6-bbe3-451d-aa8c-c7fc534a4ed4',
    'KW_DATA_AGENT_ID=b6f46b8f-ca25-4660-a048-b55d8156f713',
    'RAYFIN_PUBLIC_DATA_AGENT=on',
].join('\n'));

describe('use-env', () => {
    it('drops deployment values that belong to another workspace', () => {
        const env = '# header\nRAYFIN_PUBLIC_FRONTEND_PORT=5173\nRAYFIN_PUBLIC_API_URL=https://dev\nRAYFIN_PUBLIC_WORKSPACE_ID=e1d71b26-153a-4bee-b3dc-268e88b35967\nRAYFIN_PUBLIC_APP_ENV=DEV\n';
        const { text, dropped } = applyEnv(env, TEST_VARS);
        expect(dropped).toEqual(['RAYFIN_PUBLIC_API_URL', 'RAYFIN_PUBLIC_WORKSPACE_ID']);
        expect(text).toContain('RAYFIN_PUBLIC_FRONTEND_PORT=5173');
        expect(text).toContain('RAYFIN_PUBLIC_APP_ENV=TEST');
        expect(text).toContain('SM_KW_PORTFOLIO_ID=9552d20c-b378-4b5f-a480-01aa24f99c27');
        expect(text).toContain('KW_DATA_AGENT_ID=00000000-0000-0000-0000-000000000000');
        expect(text).toContain('RAYFIN_PUBLIC_DATA_AGENT=off');
        expect(text).not.toContain('https://dev');
        expect(text).not.toContain('APP_ENV=DEV');
    });
    it('keeps deployment values for the same workspace', () => {
        const env = 'RAYFIN_PUBLIC_API_URL=https://test\nRAYFIN_PUBLIC_WORKSPACE_ID=38A13FB2-AC64-4A82-AC2C-1D6B3A27CA60\n';
        const { text, dropped } = applyEnv(env, TEST_VARS);
        expect(dropped).toEqual([]);
        expect(text).toContain('RAYFIN_PUBLIC_API_URL=https://test');
    });
});

describe('validateVars', () => {
    it('accepts on with a real data agent id and off with the zero id', () => {
        expect(validateVars('dev', DEV_VARS)).toBeNull();
        expect(validateVars('test', TEST_VARS)).toBeNull();
    });
    it('rejects missing required keys', () => {
        const vars = new Map(TEST_VARS);
        vars.delete('KW_DATA_AGENT_ID');
        vars.delete('RAYFIN_PUBLIC_DATA_AGENT');
        expect(validateVars('test', vars)).toBe(
            'rayfin/environments/test.vars is missing KW_DATA_AGENT_ID, RAYFIN_PUBLIC_DATA_AGENT',
        );
    });
    it('rejects invalid RAYFIN_PUBLIC_DATA_AGENT values', () => {
        for (const value of ['true', 'yes', 'ON']) {
            const vars = new Map(TEST_VARS);
            vars.set('RAYFIN_PUBLIC_DATA_AGENT', value);
            expect(validateVars('test', vars)).toBe(
                `rayfin/environments/test.vars has RAYFIN_PUBLIC_DATA_AGENT=${value} (must be on or off)`,
            );
        }
    });
    it('rejects on with the placeholder zero id', () => {
        const vars = new Map(TEST_VARS);
        vars.set('RAYFIN_PUBLIC_DATA_AGENT', 'on');
        expect(validateVars('test', vars)).toBe(
            'rayfin/environments/test.vars has RAYFIN_PUBLIC_DATA_AGENT=on with placeholder KW_DATA_AGENT_ID (00000000-0000-0000-0000-000000000000)',
        );
    });
    it('rejects env label mismatch', () => {
        expect(validateVars('prod', TEST_VARS)).toBe(
            'rayfin/environments/prod.vars has RAYFIN_PUBLIC_APP_ENV=TEST',
        );
    });
    it('validates committed dev.vars, test.vars, and prod.vars files', () => {
        for (const env of ['dev', 'test', 'prod']) {
            const vars = parseVars(readFileSync(resolve(ENVIRONMENTS_DIR, `${env}.vars`), 'utf8'));
            expect(validateVars(env, vars)).toBeNull();
        }
    });
});
