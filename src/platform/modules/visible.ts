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
