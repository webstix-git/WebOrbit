import { lazy } from "react";
import { Globe, List } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const DomainsPage = lazy(() => import("./pages/list"));
const DomainDetail = lazy(() => import("./pages/detail"));
const NewDomain = lazy(() => import("./pages/new"));

/** Client domains, registrars and expiry dates (P1, docs/migration/p1-data-model.md). */
export default defineModule({
  id: "domains",
  name: "Domains",
  description: "Client domains, registrars and expiry dates",
  icon: Globe,
  layer: "core",
  sort: 30,
  permissions: ["view", "create", "edit", "delete", "manage_settings"],
  areas: {
    admin: {
      permission: "domains.view",
      pages: [
        { path: "", component: DomainsPage, nav: { label: "All domains", icon: List } },
        { path: "new", component: NewDomain, permission: "domains.create" },
        { path: ":id", component: DomainDetail },
      ],
    },
  },
  settings: {
    expiry_reminder_days: {
      type: "number[]",
      label: "Expiry reminders (days before)",
      help: "Staff are reminded this many days before a domain expires.",
      default: [60, 30, 7],
      scope: "brand",
    },
  },
});
