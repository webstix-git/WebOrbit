import type { ModuleManifest } from "./define";
import home from "@/modules/home/module";
import admin from "@/modules/admin/module";

/**
 * Every module, once. Adding a module = one import + one entry here
 * (docs/engineering/modules.md, step 4). Order does not matter; `sort` does.
 */
export const modules: readonly ModuleManifest[] = [home, admin];

export function getModule(id: string): ModuleManifest | undefined {
  return modules.find((m) => m.id === id);
}
