/**
 * App version and environment for the banner (app_plan.md section 7).
 *
 * The label comes from RAYFIN_PUBLIC_APP_ENV in the rayfin/.env of the deployment
 * (projected to VITE_RAYFIN_APP_ENV by `rayfin env` / `rayfin up`).
 * The workspace id the bundle was built for is only a check: if it is not a known
 * workspace, or it belongs to another environment than the label, the banner shows
 * UNKNOWN. It never falls back to DEV, so a bundle built for one workspace and
 * copied to another (the TEST-shows-DEV case) is visibly wrong.
 */
export type AppEnv = "DEV" | "TEST" | "PROD" | "UNKNOWN";
type KnownEnv = Exclude<AppEnv, "UNKNOWN">;

/** Known Fabric workspaces (SIMLAB-KWR-HARD-T01-*). Used as a check only. */
export const WORKSPACE_ENV: Readonly<Record<string, KnownEnv>> = {
    "e1d71b26-153a-4bee-b3dc-268e88b35967": "DEV", // SIMLAB-KWR-HARD-T01-DEV
    "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60": "TEST", // SIMLAB-KWR-HARD-T01-TEST
    "c2ff2037-e9eb-4e7f-8bb8-25c7fc8a8dd7": "PROD", // SIMLAB-KWR-HARD-T01-PROD
};

export interface EnvCheck {
    env: AppEnv;
    /** Why the result is UNKNOWN; empty when the label and the workspace agree. */
    reason: string;
}

function asKnownEnv(value: string | undefined): KnownEnv | undefined {
    const e = (value ?? "").trim().toUpperCase();
    return e === "DEV" || e === "TEST" || e === "PROD" ? e : undefined;
}

export function checkAppEnv(label: string | undefined, workspaceId: string | undefined): EnvCheck {
    const fromLabel = asKnownEnv(label);
    if (!fromLabel) {
        return { env: "UNKNOWN", reason: label?.trim() ? `label "${label.trim()}" is not DEV, TEST or PROD` : "no RAYFIN_PUBLIC_APP_ENV" };
    }
    const fromWorkspace = workspaceId ? WORKSPACE_ENV[workspaceId.trim().toLowerCase()] : undefined;
    if (!fromWorkspace) {
        return { env: "UNKNOWN", reason: workspaceId?.trim() ? "unknown workspace id" : "no workspace id" };
    }
    if (fromWorkspace !== fromLabel) {
        return { env: "UNKNOWN", reason: `label ${fromLabel}, built for the ${fromWorkspace} workspace` };
    }
    return { env: fromLabel, reason: "" };
}

export function resolveAppEnv(label: string | undefined, workspaceId: string | undefined): AppEnv {
    return checkAppEnv(label, workspaceId).env;
}

export const APP_ENV_CHECK: EnvCheck = checkAppEnv(
    import.meta.env.VITE_RAYFIN_APP_ENV,
    import.meta.env.VITE_FABRIC_WORKSPACE_ID,
);
export const APP_ENV: AppEnv = APP_ENV_CHECK.env;

export const APP_VERSION: string = __APP_VERSION__;
export const APP_COMMIT: string = __APP_COMMIT__;

export function isDataAgentOn(value: string | undefined): boolean {
    return (value ?? "").trim().toLowerCase() === "on";
}

export const dataAgentOn: boolean = isDataAgentOn(import.meta.env.VITE_RAYFIN_DATA_AGENT);
