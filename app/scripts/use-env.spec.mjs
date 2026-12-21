import { describe, expect, it } from 'vitest';
import { applyEnv, parseVars } from './use-env.mjs';

const TEST_VARS = parseVars(
    'RAYFIN_PUBLIC_APP_ENV=TEST\nKW_WORKSPACE_ID=38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60\nSM_KW_PORTFOLIO_ID=9552d20c-b378-4b5f-a480-01aa24f99c27\n',
);

describe('use-env', () => {
    it('drops deployment values that belong to another workspace', () => {
        const env = '# header\nRAYFIN_PUBLIC_FRONTEND_PORT=5173\nRAYFIN_PUBLIC_API_URL=https://dev\nRAYFIN_PUBLIC_WORKSPACE_ID=e1d71b26-153a-4bee-b3dc-268e88b35967\nRAYFIN_PUBLIC_APP_ENV=DEV\n';
        const { text, dropped } = applyEnv(env, TEST_VARS);
        expect(dropped).toEqual(['RAYFIN_PUBLIC_API_URL', 'RAYFIN_PUBLIC_WORKSPACE_ID']);
        expect(text).toContain('RAYFIN_PUBLIC_FRONTEND_PORT=5173');
        expect(text).toContain('RAYFIN_PUBLIC_APP_ENV=TEST');
        expect(text).toContain('SM_KW_PORTFOLIO_ID=9552d20c-b378-4b5f-a480-01aa24f99c27');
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
