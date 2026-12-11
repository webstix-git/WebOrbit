import type { ModuleManifest } from "./define";
import home from "@/modules/home/module";
import admin from "@/modules/admin/module";
import clients from "@/modules/clients/module";
import domains from "@/modules/domains/module";
import services from "@/modules/services/module";
import tasks from "@/modules/tasks/module";
import projects from "@/modules/projects/module";
import seoProjects from "@/modules/seo_projects/module";

/**
 * Every module, once. Adding a module = one import + one entry here
 * (docs/engineering/modules.md, step 4). Order does not matter; `sort` does.
 */
export const modules: readonly ModuleManifest[] = [
  home,
  admin,
  tasks,
  projects,
  seoProjects,
  clients,
  services,
  domains,
];

export function getModule(id: string): ModuleManifest | undefined {
  return modules.find((m) => m.id === id);
}
