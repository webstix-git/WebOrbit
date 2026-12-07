import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { NoAccess, PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, type ProfileRow, type RoleRow } from "../api";
import { emptyTeam, TeamFields, teamProblem, useSaveTeam } from "./team-form";

/** New team (a page, UI standard 4). */
export default function NewTeamPage() {
  const allowed = usePermission("admin.manage_teams");
  const q = useQuery(() => Promise.all([api.profiles(), api.roles()]), []);
  if (!allowed) return <NoAccess />;
  if (!q.data) return <PageSpinner />;
  return <NewTeamForm people={q.data[0]} roles={q.data[1]} />;
}

function NewTeamForm({ people, roles }: { people: ProfileRow[]; roles: RoleRow[] }) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const saveTeam = useSaveTeam();
  const [value, setValue] = useState(() => emptyTeam(me.brand_id));
  const [busy, setBusy] = useState(false);
  async function save() {
    const problem = teamProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const id = await saveTeam(value, roles, people);
      toast.success(`Team "${value.name.trim()}" created.`);
      navigate(`/admin/admin/teams/${id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl">
      <RecordHeader
        backTo="/admin/admin/teams"
        backLabel="Teams"
        title="New team"
        mode="create"
        saveLabel="Create team"
        busy={busy}
        onCancel={() => navigate("/admin/admin/teams")}
        onSave={() => void save()}
      />
      <Card className="p-5">
        <TeamFields value={value} onChange={setValue} people={people} />
      </Card>
    </div>
  );
}
