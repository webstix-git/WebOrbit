import { PersonAvatar } from "@/platform/auth/avatars";
import { Link } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { api, type ProfileRow, type TeamRow } from "../api";

const STATUS_TONE = { active: "green", invited: "amber", deactivated: "neutral" } as const;
const BRAND = { webstix: "Webstix", midwest: "Midwest" } as const;
const personName = (p: ProfileRow) => p.display_name || p.full_name || p.email;

type Row = ProfileRow & { teams: TeamRow[] };
const columns: Column<Row>[] = [
  {
    key: "name",
    header: "Name",
    sortValue: personName,
    render: (p) => (
      <Link to={`/admin/admin/users/${p.id}`} className="flex items-center gap-3">
        <PersonAvatar id={p.id} name={personName(p)} size="sm" />
        <span className="min-w-0">
          <span className="block font-medium text-ink-900">{p.display_name || p.full_name || "—"}</span>
          <span className="block text-xs text-ink-500">{p.email}</span>
        </span>
      </Link>
    ),
  },
  {
    key: "teams",
    header: "Team",
    sortValue: (p) => p.teams.map((t) => t.name).join(", "),
    render: (p) => <span className="text-sm text-ink-700">{p.teams.map((t) => t.name).join(", ") || "—"}</span>,
  },
  { key: "brand", header: "Company", sortValue: (p) => p.brand_id, render: (p) => BRAND[p.brand_id] },
  {
    key: "kind",
    header: "Type",
    sortValue: (p) => p.kind,
    render: (p) => <span className="capitalize">{p.kind}</span>,
  },
  {
    key: "status",
    header: "Status",
    sortValue: (p) => p.status,
    render: (p) => (
      <Badge tone={STATUS_TONE[p.status]} className="capitalize">
        {p.status}
      </Badge>
    ),
  },
];
const baseFilters: FilterDef<Row>[] = [
  {
    key: "brand",
    label: "Company",
    options: Object.entries(BRAND).map(([value, label]) => ({ value, label })),
    match: (p, v) => p.brand_id === v,
  },
  {
    key: "kind",
    label: "Type",
    options: [
      { value: "staff", label: "Staff" },
      { value: "client", label: "Clients" },
    ],
    match: (p, v) => p.kind === v,
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "active", label: "Active" },
      { value: "invited", label: "Invited" },
      { value: "deactivated", label: "Deactivated" },
    ],
    match: (p, v) => p.status === v,
  },
];

export default function UsersPage() {
  const q = useQuery(() => Promise.all([api.profiles(), api.teams()]), []);
  const [people, teams] = q.data ?? [[], []];
  const rows: Row[] = people.map((p) => ({
    ...p,
    teams: teams.filter((t) => t.team_members.some((m) => m.profile_id === p.id)),
  }));
  const filters: FilterDef<Row>[] = [
    ...baseFilters,
    {
      key: "team",
      label: "Team",
      options: teams.map((t) => ({ value: t.id, label: t.name })),
      match: (p, v) => p.teams.some((t) => t.id === v),
    },
  ];
  return (
    <div>
      <PageHeader
        title="Users"
        description="Staff and customer logins for both companies."
        primaryAction={
          <Can perm="admin.manage_users">
            <LinkButton to="/admin/admin/users/new">
              <UserPlus />
              Invite user
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(p) => p.id}
        rowHref={(p) => `/admin/admin/users/${p.id}`}
        searchText={(p) => `${p.full_name} ${p.display_name ?? ""} ${p.email}`}
        searchPlaceholder="Search name or email"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No users yet."
      />
    </div>
  );
}
