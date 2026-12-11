import { lazy } from "react";
import { Activity, BadgeDollarSign, FileSpreadsheet, LayoutTemplate, Package, Rocket } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const Estimates = lazy(() => import("./pages/estimates"));
const EstimateForm = lazy(() => import("./pages/estimate-form"));
const EstimateDetail = lazy(() => import("./pages/estimate-detail"));
const Proposal = lazy(() => import("./pages/proposal"));
const Orders = lazy(() => import("./pages/orders"));
const OrderDetail = lazy(() => import("./pages/order-detail"));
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
 * SEO Projects (docs/product/seo-projects-scope.md): estimate → proposal (PowerPoint) → approved → order.
 * Rebuilt from the MWF Estimator for both brands. An approved order is the SEO project.
 */
export default defineModule({
  id: "seo_projects",
  name: "SEO Projects",
  description: "Estimates, proposals and SEO orders",
  icon: Rocket,
  layer: "operational",
  sort: 25,
  permissions: ["view", "create", "edit", "delete", "approve", "view_cost", "manage_catalog", "manage_templates"],
  areas: {
    admin: {
      permission: "seo_projects.view",
      pages: [
        { path: "", component: Estimates, nav: { label: "Estimates", icon: FileSpreadsheet } },
        { path: "new", component: EstimateForm, permission: "seo_projects.create" },
        { path: "orders", component: Orders, nav: { label: "Orders", icon: Rocket } },
        { path: "orders/:id", component: OrderDetail },
        { path: "orders/:id/messages/new", component: MessageNew },
        { path: "orders/:id/messages/:thread", component: MessagePage },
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
