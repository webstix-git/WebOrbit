import { PersonAvatar } from "@/platform/auth/avatars";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { api, type ProfileRow, type TeamRow } from "../api";
import { personName } from "./team-form";

/** Admin → Teams: who leads whom. Team leads see their members' work (tasks, plans, time). */
export default function TeamsPage() {
  const q = useQuery(() => Promise.all([api.teams(), api.profiles()]), []);
  const [teams, people] = q.data ?? [[], []];
  const byId = new Map(people.map((p) => [p.id, p]));
  const leadsOf = (t: TeamRow) =>
    t.team_members
      .filter((m) => m.is_lead)
      .map((m) => byId.get(m.profile_id))
      .filter((p): p is ProfileRow => !!p);

  const columns: Column<TeamRow>[] = [
    {
      key: "name",
      header: "Team",
      sortValue: (t) => t.name,
      render: (t) => (
        <Link to={`/admin/admin/teams/${t.id}`} className="block">
          <span className="block font-medium text-ink-900">{t.name}</span>
          {t.description && <span className="block truncate text-xs text-ink-500">{t.description}</span>}
        </Link>
      ),
    },
    {
      key: "leads",
      header: "Leads",
      sortValue: (t) => leadsOf(t).map(personName).join(", "),
      render: (t) => (
        <span className="flex flex-wrap items-center gap-2">
          {leadsOf(t).map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5">
              <PersonAvatar id={p.id} name={personName(p)} size="sm" />
              <span className="text-sm">{personName(p)}</span>
            </span>
          ))}
        </span>
      ),
    },
    {
      key: "members",
      header: "Members",
      sortValue: (t) => t.team_members.length,
      render: (t) => <span className="tabular-nums">{t.team_members.filter((m) => !m.is_lead).length}</span>,
    },
    {
      key: "active",
      header: "Status",
      sortValue: (t) => Number(t.is_active),
      render: (t) => <Badge tone={t.is_active ? "green" : "neutral"}>{t.is_active ? "Active" : "Inactive"}</Badge>,
    },
  ];
  const filters: FilterDef<TeamRow>[] = [
    {
      key: "active",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
      ],
      match: (t, v) => t.is_active === (v === "active"),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Teams"
        description="Team leads see and manage their members' tasks, plans and time. A person can be in more than one team."
        primaryAction={
          <Can perm="admin.manage_teams">
            <LinkButton to="/admin/admin/teams/new">
              <Plus />
              New team
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={teams}
        columns={columns}
        filters={filters}
        rowKey={(t) => t.id}
        rowHref={(t) => `/admin/admin/teams/${t.id}`}
        searchText={(t) =>
          `${t.name} ${t.description ?? ""} ${t.team_members.map((m) => (byId.get(m.profile_id) ? personName(byId.get(m.profile_id)!) : "")).join(" ")}`
        }
        searchPlaceholder="Search team or person"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No teams yet."
      />
    </div>
  );
}
