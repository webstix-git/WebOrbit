import { lazy } from "react";
import { Building2, List } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const ClientsPage = lazy(() => import("./pages/list"));
const ClientDetail = lazy(() => import("./pages/detail"));
const NewClient = lazy(() => import("./pages/new"));

/** Client organizations and their contacts (P1, docs/migration/p1-data-model.md). */
export default defineModule({
  id: "clients",
  name: "Clients",
  description: "Client companies and their contacts",
  icon: Building2,
  layer: "core",
  sort: 10,
  permissions: ["view", "create", "edit", "delete"],
  areas: {
    admin: {
      permission: "clients.view",
      pages: [
        { path: "", component: ClientsPage, nav: { label: "All clients", icon: List } },
        { path: "new", component: NewClient, permission: "clients.create" },
        { path: ":id", component: ClientDetail },
      ],
    },
  },
});
