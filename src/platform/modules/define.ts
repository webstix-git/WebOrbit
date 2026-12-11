import type { ComponentType, LazyExoticComponent } from "react";
import type { LucideIcon } from "lucide-react";
import type { PermissionKey } from "@/platform/permissions/can";

/**
 * The module contract. Every module exports `defineModule({...})` from
 * src/modules/<id>/module.ts and is listed once in src/platform/modules/registry.ts.
 * Rules and the step-by-step guide: docs/engineering/modules.md
 */

export type ModuleLayer = "platform" | "core" | "operational" | "internal" | "reporting";

export interface ModulePage {
  /** Path inside the module, e.g. "" (module home), "users", "users/:id". */
  path: string;
  component: LazyExoticComponent<ComponentType>;
  /** Show in the module's side menu. Omit for detail pages. */
  nav?: { label: string; icon?: LucideIcon; permission?: PermissionKey };
  /** Extra permission needed to open this page (the area permission is always needed). */
  permission?: PermissionKey;
}

export interface ModuleArea {
  /** Permission needed to see the module's tile and open it in this area. */
  permission: PermissionKey;
  pages: ModulePage[];
}

export type SettingDef =
  | { type: "boolean"; label: string; help?: string; default: boolean; scope: SettingScope }
  | { type: "number"; label: string; help?: string; default: number; scope: SettingScope; min?: number; max?: number }
  | { type: "number[]"; label: string; help?: string; default: number[]; scope: SettingScope }
  | { type: "text"; label: string; help?: string; default: string; scope: SettingScope }
  | {
      type: "select";
      label: string;
      help?: string;
      default: string;
      scope: SettingScope;
      options: { value: string; label: string }[];
    };

/** The most specific level this setting may be overridden at. */
export type SettingScope = "default" | "brand" | "market";

export interface ModuleManifest {
  /** Lower-case id, same as the folder name and the database modules.id. */
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  layer: ModuleLayer;
  /** Launcher order (lower first). */
  sort: number;
  /** Actions; the database must register exactly these (npm run check:modules). */
  permissions: readonly string[];
  areas: { admin?: ModuleArea; portal?: ModuleArea };
  /** Fields of the module's auto-built Settings tab. Needs the "manage_settings" permission. */
  settings?: Record<string, SettingDef>;
  /** Email template keys this module sends (P3: managed in Admin → Email templates). */
  emails?: string[];
  /** Scheduled Edge Functions (P3+). */
  jobs?: { fn: string; cron: string }[];
  /** Hide from the launcher (e.g. the home module itself). */
  hideTile?: boolean;
  /**
   * Top-bar search while this app is open (admin area). `run` should load its code with a dynamic import so
   * the search costs nothing until someone types. Results respect RLS like any other read.
   */
  search?: { placeholder: string; run: (query: string) => Promise<SearchResult[]> };
  /**
   * Small counts shown on this app's menu links (admin area), keyed by page path ("" = the index page), e.g.
   * estimates waiting for a follow-up. Load code with a dynamic import; return 0 or leave a key out to hide it.
   */
  navCounts?: () => Promise<Record<string, number>>;
  /** The app's card on the All apps page: a highlighted badge (e.g. "2 to follow up") and a small note. */
  launcherInfo?: () => Promise<{ badge?: string; note?: string }>;
}

/** One top-bar search hit: a link inside the app. */
export interface SearchResult {
  id: string;
  label: string;
  hint?: string;
  /** Heading the result is listed under, e.g. "Clients". */
  group: string;
  /** Full path, e.g. /admin/seo_projects/<id>. */
  to: string;
}

export function defineModule<const M extends ModuleManifest>(m: M): M {
  if (!/^[a-z][a-z0-9_]*$/.test(m.id)) throw new Error(`Module id "${m.id}" must be lower_snake_case`);
  for (const area of Object.values(m.areas)) {
    if (!area) continue;
    const [mod, action] = area.permission.split(".");
    if (mod !== m.id || !m.permissions.includes(action))
      throw new Error(`Module "${m.id}": area permission ${area.permission} is not one of its own permissions`);
  }
  if (m.settings && !m.permissions.includes("manage_settings"))
    throw new Error(`Module "${m.id}" has settings, so it must declare the "manage_settings" permission`);
  return m;
}
