import { lazy } from "react";
import { Activity, BadgeDollarSign, FileSpreadsheet, LayoutTemplate, Package, Rocket } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const Estimates = lazy(() => import("./pages/estimates"));
const EstimateForm = lazy(() => import("./pages/estimate-form"));
const EstimateDetail = lazy(() => import("./pages/estimate-detail"));
const EstimateEmail = lazy(() => import("./pages/estimate-email"));
const Proposal = lazy(() => import("./pages/proposal"));
const Projects = lazy(() => import("./pages/projects"));
const ProjectDetail = lazy(() => import("./pages/project-detail"));
const OldOrderLink = lazy(() => import("./pages/old-order-link"));
const Catalog = lazy(() => import("./pages/catalog"));
const ProductPage = lazy(() => import("./pages/product"));
const ProposalSettings = lazy(() => import("./pages/proposal-settings"));
const Pricing = lazy(() => import("./pages/pricing"));
const MessageNew = lazy(() => import("./pages/message-new"));
const MessagePage = lazy(() => import("./pages/message"));
const ActivityPage = lazy(() => import("./pages/activity"));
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
  areas: {
    admin: {
      permission: "seo_projects.view",
      pages: [
        { path: "", component: Estimates, nav: { label: "Estimates", icon: FileSpreadsheet } },
        { path: "new", component: EstimateForm, permission: "seo_projects.create" },
        { path: "projects", component: Projects, nav: { label: "Projects", icon: Rocket } },
        { path: "projects/:id", component: ProjectDetail },
        { path: "projects/:id/messages/new", component: MessageNew },
        { path: "projects/:id/messages/:thread", component: MessagePage },
        // Links from before the rename (/orders/...) still work.
        { path: "orders/*", component: OldOrderLink },
        { path: "activity", component: ActivityPage, nav: { label: "Activity", icon: Activity } },
        {
          path: "catalog",
          component: Catalog,
          permission: "seo_projects.manage_catalog",
          nav: { label: "Campaigns & products", icon: Package, permission: "seo_projects.manage_catalog" },
        },
        { path: "catalog/:id", component: ProductPage, permission: "seo_projects.manage_catalog" },
        {
          path: "pricing",
          component: Pricing,
          permission: "seo_projects.manage_catalog",
          nav: { label: "Pricing", icon: BadgeDollarSign, permission: "seo_projects.manage_catalog" },
        },
        {
          path: "proposal-settings",
          component: ProposalSettings,
          permission: "seo_projects.manage_templates",
          nav: { label: "Proposal settings", icon: LayoutTemplate, permission: "seo_projects.manage_templates" },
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
