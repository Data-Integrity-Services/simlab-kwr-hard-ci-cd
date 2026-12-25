/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Rayfin API base URL (e.g. http://localhost:5168). */
  readonly VITE_RAYFIN_API_URL?: string;
  /** Rayfin publishable key (pk-...). */
  readonly VITE_RAYFIN_PUBLISHABLE_KEY?: string;
  /** Fabric workspace ID — maps to FabricAuthOptions.workspaceId. */
  readonly VITE_FABRIC_WORKSPACE_ID?: string;
  /** Fabric/Rayfin item ID — maps to FabricAuthOptions.projectId. */
  readonly VITE_FABRIC_ITEM_ID?: string;
  /** Fabric portal base URL (e.g. https://app.fabric.microsoft.com/). */
  readonly VITE_FABRIC_PORTAL_URL?: string;
  /** Banner label DEV | TEST | PROD, projected from RAYFIN_PUBLIC_APP_ENV in rayfin/.env (app_plan.md section 7). */
  readonly VITE_RAYFIN_APP_ENV?: string;
  /** Whether the data agent chat is shown ("on" | "off"), projected from RAYFIN_PUBLIC_DATA_AGENT. */
  readonly VITE_RAYFIN_DATA_AGENT?: string;
}

/** Injected by vite.config.ts: version from rayfin/rayfin.yml and the git short commit. */
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}