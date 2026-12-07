import { lazy } from "react";
import { FolderKanban, Gauge, LayoutTemplate, ListTree } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const ProjectsPage = lazy(() => import("./pages/list"));
const NewProject = lazy(() => import("./pages/new"));
const ProjectDetail = lazy(() => import("./pages/detail"));
const HoursReport = lazy(() => import("./pages/report"));
const Templates = lazy(() => import("./pages/templates"));
const TemplateDetail = lazy(() => import("./pages/template-detail"));
const StagesStatuses = lazy(() => import("./pages/settings"));

/** Projects (P3, docs/product/projects-scope.md): stages, deliverables, key approvals, hours vs estimate. */
export default defineModule({
  id: "projects",
  name: "Projects",
  description: "Client projects: stages, deliverables, approvals, hours",
  icon: FolderKanban,
  layer: "operational",
  sort: 20,
  permissions: ["view", "create", "edit", "delete", "manage_settings"],
  areas: {
    admin: {
      permission: "projects.view",
      pages: [
        { path: "", component: ProjectsPage, nav: { label: "Projects", icon: FolderKanban } },
        { path: "report", component: HoursReport, nav: { label: "Hours vs estimate", icon: Gauge } },
        {
          path: "templates",
          component: Templates,
          permission: "projects.manage_settings",
          nav: { label: "Templates", icon: LayoutTemplate, permission: "projects.manage_settings" },
        },
        { path: "templates/:id", component: TemplateDetail, permission: "projects.manage_settings" },
        {
          path: "settings",
          component: StagesStatuses,
          permission: "projects.manage_settings",
          nav: { label: "Stages & statuses", icon: ListTree, permission: "projects.manage_settings" },
        },
        { path: "new", component: NewProject, permission: "projects.create" },
        { path: ":id", component: ProjectDetail },
      ],
    },
  },
});
