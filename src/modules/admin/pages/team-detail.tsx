import { PersonAvatar } from "@/platform/auth/avatars";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { api, type ProfileRow, type RoleRow, type TeamInput, type TeamRow } from "../api";
import { personName, TeamFields, teamProblem, teamToInput, useSaveTeam } from "./team-form";

export default function TeamDetail() {
  const { id = "" } = useParams();
  const q = useQuery(() => Promise.all([api.team(id), api.profiles(), api.roles()]), [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <TeamRecord team={q.data[0]} people={q.data[1]} roles={q.data[2]} reload={q.reload} />;
}

function TeamRecord({
  team,
  people,
  roles,
  reload,
}: {
  team: TeamRow;
  people: ProfileRow[];
  roles: RoleRow[];
  reload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = usePermission("admin.manage_teams");
  const saveTeam = useSaveTeam();
  const edit = useEditable<TeamInput>(teamToInput(team));
  const [busy, setBusy] = useState(false);
  const byId = new Map(people.map((p) => [p.id, p]));
  const members = team.team_members
    .map((m) => ({ ...m, person: byId.get(m.profile_id) }))
    .filter((m) => m.person)
    .toSorted(
      (a, b) => Number(b.is_lead) - Number(a.is_lead) || personName(a.person!).localeCompare(personName(b.person!)),
    );

  async function save() {
    const d = edit.draft;
    if (!d) return;
    const problem = teamProblem(d);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await saveTeam(d, roles, people, team.id);
      toast.success("Team saved.");
      edit.done();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Delete "${team.name}"?`,
      message: "Its leads stop seeing the members' work through this team. People and their work are not deleted.",
      confirmLabel: "Delete team",
    });
    if (!ok) return;
    try {
      await api.deleteTeam(team.id);
      toast.success(`Team "${team.name}" deleted.`);
      navigate("/admin/admin/teams");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <RecordHeader
        backTo="/admin/admin/teams"
        backLabel="Teams"
        title={team.name}
        badges={<Badge tone={team.is_active ? "green" : "neutral"}>{team.is_active ? "Active" : "Inactive"}</Badge>}
        subtitle={`${members.length} ${members.length === 1 ? "person" : "people"} · added ${formatDate(team.created_at.slice(0, 10))}`}
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canManage}
        canDelete={canManage}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
      />
      {edit.draft ? (
        <Card className="p-5">
          <TeamFields value={edit.draft} onChange={edit.setDraft} people={people} />
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <ViewFields
              items={[
                { label: "Team name", value: team.name },
                { label: "Status", value: team.is_active ? "Active" : "Inactive" },
                { label: "Description", value: team.description, wide: true },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="People" description="Leads see and manage the members' tasks, plans and time." />
            <ul className="divide-y divide-ink-100" data-testid="team-people">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <PersonAvatar id={m.profile_id} name={personName(m.person!)} size="sm" />
                  <Link to={`/admin/admin/users/${m.profile_id}`} className="font-medium text-ink-900 hover:underline">
                    {personName(m.person!)}
                  </Link>
                  {m.is_lead && <Badge tone="brand">Lead</Badge>}
                </li>
              ))}
              {members.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-500">Nobody yet.</li>}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
