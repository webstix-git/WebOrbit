// TEMPLATE — copy this folder to src/modules/<your_id>/ to start a new module.
// Not registered, so it is never built into the app. Guide: docs/engineering/modules.md
import { lazy } from "react";
import { Boxes, List } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const ListPage = lazy(() => import("./pages/list"));
const DetailPage = lazy(() => import("./pages/detail"));
const NewPage = lazy(() => import("./pages/new"));

export default defineModule({
  id: "template_items", // 1. rename: lower_snake_case, same as the folder and the migration
  name: "Template items",
  description: "What this module is for, in one line",
  icon: Boxes,
  layer: "operational",
  sort: 100,
  // 2. actions; the migration must register exactly these (npm run check:modules)
  permissions: ["view", "create", "edit", "delete", "manage_settings"],
  areas: {
    admin: {
      permission: "template_items.view",
      pages: [
        { path: "", component: ListPage, nav: { label: "All items", icon: List } },
        { path: "new", component: NewPage, permission: "template_items.create" },
        { path: ":id", component: DetailPage },
      ],
    },
    // portal: { permission: "template_items.view", pages: [...] },  // only if customers use it
  },
  settings: {
    reminder_days: {
      type: "number[]",
      label: "Reminder days",
      help: "Days after sending to remind",
      default: [3, 7],
      scope: "brand",
    },
  },
  emails: [],
  jobs: [],
});
