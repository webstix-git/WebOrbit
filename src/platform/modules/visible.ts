import { Settings, type LucideIcon } from "lucide-react";
import type { Area, Me } from "@/platform/types";
import { can } from "@/platform/permissions/can";
import type { ModuleManifest } from "./define";

/** Modules this person may open in an area: switched on for their brand + area permission. */
export function visibleModules(all: readonly ModuleManifest[], me: Me | null, area: Area): ModuleManifest[] {
  return all
    .filter((m) => m.areas[area] && can(me, m.areas[area]!.permission))
    .toSorted((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

/** Tiles for the launcher (modules that are not hidden). */
export function launcherTiles(all: readonly ModuleManifest[], me: Me | null, area: Area): ModuleManifest[] {
  return visibleModules(all, me, area).filter((m) => !m.hideTile);
}

export interface AppNavItem {
  /** Path under /admin/<id>; "" is the app's index, "settings" its settings screen. */
  path: string;
  label: string;
  icon: LucideIcon;
}

/**
 * The left nav inside an app: its index page first (when it has a nav label), then its other nav pages, then
 * Settings. Pages the person may not open are left out.
 */
export function appNav(m: ModuleManifest, me: Me | null, area: Area = "admin"): AppNavItem[] {
  const pages = m.areas[area]?.pages ?? [];
  const items: AppNavItem[] = pages
    .filter(
      (p) => p.nav && (!p.nav.permission || can(me, p.nav.permission)) && (!p.permission || can(me, p.permission)),
    )
    .toSorted((a, b) => Number(a.path !== "") - Number(b.path !== ""))
    .map((p) => ({ path: p.path, label: p.nav!.label, icon: p.nav!.icon ?? m.icon }));
  if (area === "admin" && m.settings && can(me, `${m.id}.manage_settings`))
    items.push({ path: "settings", label: "Settings", icon: Settings });
  return items;
}

/** Which nav item is current: an exact or prefix match on a non-index item, else the index (list, new, detail). */
export function activeNavPath(items: readonly AppNavItem[], rest: string): string | null {
  const hit = items.find((i) => i.path !== "" && (rest === i.path || rest.startsWith(`${i.path}/`)));
  if (hit) return hit.path;
  return items.some((i) => i.path === "") ? "" : null;
}
