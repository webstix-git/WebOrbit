import { lazy } from "react";
import { Activity, FileSpreadsheet, Rocket } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const Estimates = lazy(() => import("./pages/estimates"));
const EstimateForm = lazy(() => import("./pages/estimate-form"));
const EstimateDetail = lazy(() => import("./pages/estimate-detail"));
const EstimateEmail = lazy(() => import("./pages/estimate-email"));
const Proposal = lazy(() => import("./pages/proposal"));
const OldOrderLink = lazy(() => import("./pages/old-order-link"));
const Catalog = lazy(() => import("./pages/catalog"));
const ProductPage = lazy(() => import("./pages/product"));
const ProposalSettings = lazy(() => import("./pages/proposal-settings"));
const Pricing = lazy(() => import("./pages/pricing"));
const MessageNew = lazy(() => import("./pages/message-new"));
const MessagePage = lazy(() => import("./pages/message"));
// This branch shows the screens of the approved prototype; the earlier project and activity pages stay in the
// code (projects.tsx, project-detail.tsx, activity.tsx) for when the project workspace is designed.
const SoldProjects = lazy(() => import("./pages/sold-projects"));
const ProjectHandoff = lazy(() => import("./pages/project-handoff"));
const EstimateActivity = lazy(() => import("./pages/estimate-activity"));
const PortalProjects = lazy(() => import("./pages/portal-projects"));
const PortalProject = lazy(() => import("./pages/portal-project"));

/**
 * SEO Projects (docs/product/seo-projects-scope.md): estimate → proposal (PowerPoint) → approved → project.
 * Rebuilt from the MWF Estimator for both brands. An approved estimate becomes an SEO project (table seo_orders).
 */
export default defineModule({
  id: "seo_projects",
  name: "SEO Projects",
  description: "Estimates, proposals and SEO projects",
  icon: Rocket,
  layer: "operational",
  sort: 25,
  permissions: ["view", "create", "edit", "delete", "approve", "view_cost", "manage_catalog", "manage_templates"],
  search: {
    placeholder: "Find a client or estimate",
    run: async (q: string) => (await import("./search")).searchSeo(q),
  },
  navCounts: async () => (await import("./search")).seoNavCounts(),
  launcherInfo: async () => (await import("./search")).seoLauncherInfo(),
  areas: {
    admin: {
      permission: "seo_projects.view",
      pages: [
        { path: "", component: Estimates, nav: { label: "Estimates", icon: FileSpreadsheet } },
        { path: "new", component: EstimateForm, permission: "seo_projects.create" },
        { path: "projects", component: SoldProjects, nav: { label: "Projects", icon: Rocket } },
        { path: "projects/:id", component: ProjectHandoff },
        { path: "projects/:id/messages/new", component: MessageNew },
        { path: "projects/:id/messages/:thread", component: MessagePage },
        // Links from before the rename (/orders/...) still work.
        { path: "orders/*", component: OldOrderLink },
        { path: "activity", component: EstimateActivity, nav: { label: "Activity", icon: Activity } },
        {
          path: "catalog",
          component: Catalog,
          permission: "seo_projects.manage_catalog",
        },
        { path: "catalog/:id", component: ProductPage, permission: "seo_projects.manage_catalog" },
        {
          path: "pricing",
          component: Pricing,
          permission: "seo_projects.manage_catalog",
        },
        {
          path: "proposal-settings",
          component: ProposalSettings,
          permission: "seo_projects.manage_templates",
        },
        { path: ":id", component: EstimateDetail },
        { path: ":id/edit", component: EstimateForm, permission: "seo_projects.edit" },
        { path: ":id/email", component: EstimateEmail, permission: "seo_projects.edit" },
        { path: ":id/proposal", component: Proposal },
      ],
    },
    portal: {
      permission: "seo_projects.view",
      pages: [
        { path: "", component: PortalProjects },
        { path: ":id", component: PortalProject },
        { path: ":id/messages/new", component: MessageNew },
        { path: ":id/messages/:thread", component: MessagePage },
      ],
    },
  },
});
