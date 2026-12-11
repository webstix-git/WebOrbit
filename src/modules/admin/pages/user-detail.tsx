import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Eye } from "lucide-react";
import { startViewAs, viewAsSite } from "@/platform/auth/view-as";
import { Button } from "@/components/ui/button";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { useMe } from "@/platform/auth/session";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { api, type MarketRow, type ProfileRow, type RoleRow, type TeamRow } from "../api";
import { CheckList, marketsFor, rolesFor } from "./role-pickers";
import { SetPasswordCard } from "./set-password-card";

export default function UserDetail() {
  const { id = "" } = useParams();
  const q = useQuery(
    () =>
      Promise.all([
        api.profile(id),
        api.roles(),
        api.markets(),
        api.userRoles(id),
        api.userMarkets(id),
        api.profiles(),
        api.teams(),
      ]),
    [id],
  );
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <UserRecord data={q.data} reload={q.reload} />;
}

type Loaded = [ProfileRow, RoleRow[], MarketRow[], string[], string[], ProfileRow[], TeamRow[]];
interface Draft {
  display_name: string;
  status: ProfileRow["status"];
  role_ids: string[];
  market_ids: string[];
}
const STATUS = { invited: "Invited", active: "Active", deactivated: "Deactivated" } as const;
const nameOf = (x: ProfileRow) => x.display_name || x.full_name || x.email;

function UserRecord({ data, reload }: { data: Loaded; reload: () => Promise<void> }) {
  const me = useMe();
  const toast = useToast();
  const canManage = usePermission("admin.manage_users");
  const [p, roles, markets, currentRoles, currentMarkets, people, teams] = data;
  const meRow = people.find((x) => x.id === me.id);
  const edit = useEditable<Draft>({
    display_name: p.display_name ?? "",
    status: p.status,
    role_ids: currentRoles,
    market_ids: currentMarkets,
  });
  const [busy, setBusy] = useState(false);
  const roleOptions = rolesFor(roles, p.brand_id, p.kind);
  const superRole = roles.find((r) => r.key === "super_admin");
  const isSuperTarget = roles.some((r) => r.key === "super_admin" && currentRoles.includes(r.id));
  const canViewAs = me.is_super_admin && p.status === "active" && p.id !== me.id && !isSuperTarget;
  const myTeams = teams
    .map((t) => ({ team: t, lead: t.team_members.find((m) => m.profile_id === p.id)?.is_lead }))
    .filter((x) => x.lead !== undefined);
  const d = edit.draft;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => d && edit.setDraft({ ...d, [k]: v });

  async function save() {
    if (!d) return;
    setBusy(true);
    try {
      const upd = await supabase
        .from("profiles")
        .update({ display_name: d.display_name.trim() || null, status: d.status })
        .eq("id", p.id);
      if (upd.error) throw new Error(upd.error.message);
      const addRoles = d.role_ids.filter((r) => !currentRoles.includes(r));
      const delRoles = currentRoles.filter((r) => !d.role_ids.includes(r));
      if (addRoles.length) {
        const r = await supabase.from("user_roles").insert(addRoles.map((role_id) => ({ profile_id: p.id, role_id })));
        if (r.error) throw new Error(r.error.message);
      }
      if (delRoles.length) {
        const r = await supabase.from("user_roles").delete().eq("profile_id", p.id).in("role_id", delRoles);
        if (r.error) throw new Error(r.error.message);
      }
      const addM = d.market_ids.filter((m) => !currentMarkets.includes(m));
      const delM = currentMarkets.filter((m) => !d.market_ids.includes(m));
      if (addM.length) {
        const r = await supabase
          .from("profile_markets")
          .insert(addM.map((market_id) => ({ profile_id: p.id, market_id })));
        if (r.error) throw new Error(r.error.message);
      }
      if (delM.length) {
        const r = await supabase.from("profile_markets").delete().eq("profile_id", p.id).in("market_id", delM);
        if (r.error) throw new Error(r.error.message);
      }
      toast.success("User saved.");
      edit.done();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const roleBadges = (ids: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {roles
        .filter((r) => ids.includes(r.id))
        .map((r) => (
          <Badge key={r.id} tone="brand">
            {r.name}
          </Badge>
        ))}
      {ids.length === 0 && <span className="text-sm text-ink-400">None</span>}
    </div>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <RecordHeader
        backTo="/admin/admin/users"
        backLabel="Users"
        title={nameOf(p)}
        badges={
          <Badge tone={p.status === "active" ? "green" : p.status === "invited" ? "amber" : "neutral"}>
            {STATUS[p.status]}
          </Badge>
        }
        subtitle={`${p.email} · ${p.brand_id === "webstix" ? "Webstix" : "Midwest"} ${p.kind} · added ${formatDate(p.created_at.slice(0, 10))}`}
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canManage}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        extra={
          canViewAs && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                // The other brand's site opens in a new tab; open it now, inside the click, or the browser blocks it.
                const tab = viewAsSite(p.brand_id) ? window.open("about:blank", "_blank") : null;
                setBusy(true);
                try {
                  await startViewAs(p.id, p.brand_id, nameOf(meRow ?? p), window.location.pathname, tab);
                  if (tab) setBusy(false);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                  setBusy(false);
                }
              }}
            >
              <Eye />
              View as
            </Button>
          )
        }
      />
      <Card>
        <CardHeader title="Profile" />
        <div className="p-5">
          {d ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Display name" htmlFor="dn" hint="What customers see instead of the email.">
                <Input id="dn" value={d.display_name} onChange={(e) => set("display_name", e.target.value)} />
              </FormField>
              <FormField label="Status" className="sm:col-span-2">
                <RadioGroup
                  name="st"
                  value={d.status}
                  disabled={p.id === me.id}
                  onChange={(v) => set("status", v)}
                  options={Object.entries(STATUS).map(([value, label]) => ({ value: value as Draft["status"], label }))}
                />
              </FormField>
            </div>
          ) : (
            <ViewFields
              items={[
                { label: "Display name", value: p.display_name },
                { label: "Status", value: STATUS[p.status] },
              ]}
            />
          )}
        </div>
      </Card>
      {me.is_super_admin && p.id !== me.id && p.status !== "invited" && (
        <SetPasswordCard profileId={p.id} name={nameOf(p)} />
      )}
      {p.kind === "staff" && (
        <Card data-testid="user-teams">
          <CardHeader
            title="Teams"
            description="Team leads see and manage their members' work. Change teams in Admin → Teams."
            action={
              <Link to="/admin/admin/teams" className="text-sm text-brand-700 hover:underline">
                All teams
              </Link>
            }
          />
          <ul className="divide-y divide-ink-100">
            {myTeams.map(({ team, lead }) => (
              <li key={team.id} className="flex items-center gap-2 px-5 py-3 text-sm">
                <Link to={`/admin/admin/teams/${team.id}`} className="font-medium text-ink-900 hover:underline">
                  {team.name}
                </Link>
                {lead && <Badge tone="brand">Lead</Badge>}
                {!team.is_active && <Badge>Inactive</Badge>}
              </li>
            ))}
            {myTeams.length === 0 && <li className="px-5 py-5 text-sm text-ink-500">Not in a team yet.</li>}
          </ul>
        </Card>
      )}
      <Card>
        <CardHeader
          title="Roles"
          description={
            p.kind === "staff"
              ? "Staff roles decide which apps and actions they get."
              : "Customer roles for the customer area."
          }
        />
        <div className="p-5">
          {d ? (
            <CheckList
              items={roleOptions}
              selected={d.role_ids}
              onChange={(ids) => set("role_ids", ids)}
              disabled={(r) => r.id === superRole?.id && !me.is_super_admin}
            />
          ) : (
            roleBadges(currentRoles)
          )}
        </div>
      </Card>
      {p.kind === "staff" && p.brand_id === "midwest" && (
        <Card>
          <CardHeader title="Markets" description="Midwest staff only see data from their markets." />
          <div className="p-5">
            {d ? (
              <CheckList
                items={marketsFor(markets, "midwest")}
                selected={d.market_ids}
                onChange={(ids) => set("market_ids", ids)}
              />
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {markets
                  .filter((m) => currentMarkets.includes(m.id))
                  .map((m) => (
                    <Badge key={m.id}>{m.name}</Badge>
                  ))}
                {currentMarkets.length === 0 && <span className="text-sm text-ink-400">None</span>}
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
