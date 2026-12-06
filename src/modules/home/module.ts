import { lazy } from "react";
import { House } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const Profile = lazy(() => import("./pages/profile"));

/** Home: the launcher itself is the area index; this module adds "My profile". */
export default defineModule({
  id: "home",
  name: "Home",
  description: "Launcher and my profile",
  icon: House,
  layer: "platform",
  sort: 0,
  hideTile: true,
  permissions: ["view"],
  areas: {
    admin: { permission: "home.view", pages: [{ path: "profile", component: Profile }] },
    portal: { permission: "home.view", pages: [{ path: "profile", component: Profile }] },
  },
});
