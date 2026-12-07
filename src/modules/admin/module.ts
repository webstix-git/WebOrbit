import { lazy } from "react";
import { ShieldCheck, Users, UsersRound, KeyRound, Blocks, MapPin, ScrollText } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const UsersPage = lazy(() => import("./pages/users"));
const UserDetail = lazy(() => import("./pages/user-detail"));
const InvitePage = lazy(() => import("./pages/invite"));
const RolesPage = lazy(() => import("./pages/roles"));
const ModulesPage = lazy(() => import("./pages/modules"));
const MarketsPage = lazy(() => import("./pages/markets"));
const AuditPage = lazy(() => import("./pages/audit"));
const TeamsPage = lazy(() => import("./pages/teams"));
const NewTeamPage = lazy(() => import("./pages/team-new"));
const TeamDetail = lazy(() => import("./pages/team-detail"));

/** Super Admin area on crm.webstix.com (architecture §3, §5). */
export default defineModule({
  id: "admin",
  name: "Admin",
  description: "Users, teams, roles, modules, markets, settings and audit log",
  icon: ShieldCheck,
  layer: "platform",
  sort: 1000,
  permissions: [
    "view",
    "view_users",
    "manage_users",
    "manage_teams",
    "manage_roles",
    "manage_modules",
    "manage_markets",
    "view_audit",
    "manage_settings",
  ],
  areas: {
    admin: {
      permission: "admin.view",
      pages: [
        { path: "", component: UsersPage, permission: "admin.view_users" },
        { path: "users", component: UsersPage, permission: "admin.view_users", nav: { label: "Users", icon: Users } },
        { path: "users/new", component: InvitePage, permission: "admin.manage_users" },
        { path: "users/:id", component: UserDetail, permission: "admin.view_users" },
        {
          path: "teams",
          component: TeamsPage,
          permission: "admin.view_users",
          nav: { label: "Teams", icon: UsersRound },
        },
        { path: "teams/new", component: NewTeamPage, permission: "admin.manage_teams" },
        { path: "teams/:id", component: TeamDetail, permission: "admin.view_users" },
        {
          path: "roles",
          component: RolesPage,
          permission: "admin.manage_roles",
          nav: { label: "Roles & permissions", icon: KeyRound },
        },
        {
          path: "modules",
          component: ModulesPage,
          permission: "admin.manage_modules",
          nav: { label: "Modules", icon: Blocks },
        },
        {
          path: "markets",
          component: MarketsPage,
          permission: "admin.manage_markets",
          nav: { label: "Markets", icon: MapPin },
        },
        {
          path: "audit",
          component: AuditPage,
          permission: "admin.view_audit",
          nav: { label: "Audit log", icon: ScrollText },
        },
      ],
    },
  },
  settings: {
    require_staff_mfa: {
      type: "boolean",
      label: "Require two-step sign-in for staff",
      help: "Staff must use an authenticator app. Recommended on in production.",
      default: false,
      scope: "brand",
    },
  },
});
