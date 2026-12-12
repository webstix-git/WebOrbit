import type { ModuleManifest } from "./define";
import home from "@/modules/home/module";
import admin from "@/modules/admin/module";
import clients from "@/modules/clients/module";
import domains from "@/modules/domains/module";
import services from "@/modules/services/module";
import tasks from "@/modules/tasks/module";
import projects from "@/modules/projects/module";
import seoProjects from "@/modules/seo_projects/module";
import seoReports from "@/modules/seo_reports/module";

/**
 * Every module, once. Adding a module = one import + one entry here
 * (docs/engineering/modules.md, step 4). Order does not matter; `sort` does.
 */
const all: readonly ModuleManifest[] = [
  home,
  admin,
  tasks,
  projects,
  seoProjects,
  seoReports,
  clients,
  services,
  domains,
];

/**
 * Switched on in this build. The SEO estimates redesign branch shows only SEO Projects (plus Home for "My
 * profile"); the other apps keep their code and come back by adding them here. Remove this filter when the
 * branch is merged.
 */
const ON = new Set(["home", "seo_projects", "seo_reports"]);
export const modules: readonly ModuleManifest[] = all.filter((m) => ON.has(m.id));

/** Apps that are off in this build: the All apps page lists them as coming soon. */
export const comingSoon: readonly ModuleManifest[] = all.filter((m) => !ON.has(m.id));

export function getModule(id: string): ModuleManifest | undefined {
  return modules.find((m) => m.id === id);
}
