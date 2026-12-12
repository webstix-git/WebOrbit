import { lazy } from "react";
import { FileBarChart } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const Reports = lazy(() => import("./pages/reports"));

/**
 * SEO Reports: the monthly report of every SEO project in one place: what is late, what is due, what was shared
 * and whether the client opened it. It reads the SEO Projects tables (the same RLS applies); reports are added
 * from a message or from here.
 */
export default defineModule({
  id: "seo_reports",
  name: "SEO Reports",
  description: "Monthly reports for every SEO project: what is due, late and shared",
  icon: FileBarChart,
  layer: "operational",
  sort: 26,
  permissions: ["view"],
  launcherInfo: async () => (await import("./data")).reportsLauncherInfo(),
  areas: {
    admin: {
      permission: "seo_reports.view",
      pages: [{ path: "", component: Reports, nav: { label: "Reports", icon: FileBarChart } }],
    },
  },
});
