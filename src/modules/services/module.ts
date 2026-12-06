import { lazy } from "react";
import { BookOpen, Layers, List } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const ClientServicesPage = lazy(() => import("./pages/list"));
const CatalogPage = lazy(() => import("./pages/catalog"));

/** WebStix's service catalog and the services each client has (P1, docs/migration/p1-data-model.md). */
export default defineModule({
  id: "services",
  name: "Services",
  description: "Service catalog, client services and renewals",
  icon: Layers,
  layer: "core",
  sort: 20,
  permissions: ["view", "create", "edit", "delete", "manage_catalog", "manage_settings"],
  areas: {
    admin: {
      permission: "services.view",
      pages: [
        { path: "", component: ClientServicesPage, nav: { label: "Client services", icon: List } },
        { path: "catalog", component: CatalogPage, nav: { label: "Catalog", icon: BookOpen } },
      ],
    },
  },
  settings: {
    renewal_reminder_days: {
      type: "number[]",
      label: "Renewal reminders (days before)",
      help: "Staff are reminded this many days before a client service renews.",
      default: [30, 7],
      scope: "brand",
    },
  },
});
