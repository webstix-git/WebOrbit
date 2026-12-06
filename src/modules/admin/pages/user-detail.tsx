import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { useMe } from "@/platform/auth/session";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { api, type MarketRow, type ProfileRow, type RoleRow } from "../api";
import { CheckList, marketsFor, rolesFor } from "./role-pickers";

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
      ]),
    [id],
  );
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  // Re-mount the form whenever fresh data arrives, so its state starts from the database.
  return (
    <UserForm key={JSON.stringify(q.data.slice(0, 1).concat(q.data.slice(3, 5)))} data={q.data} reload={q.reload} />
  );
}

type Loaded = [ProfileRow, RoleRow[], MarketRow[], string[], string[], ProfileRow[]];

function UserForm({ data, reload }: { data: Loaded; reload: () => Promise<void> }) {
  const me = useMe();
  const canManage = usePermission("admin.manage_users");
  const [p, roles, markets, currentRoles, currentMarkets, people] = data;
  const [displayName, setDisplayName] = useState(p.display_name ?? "");
  const [status, setStatus] = useState<string>(p.status);
  const [managerId, setManagerId] = useState(p.manager_id ?? "");
  const [roleIds, setRoleIds] = useState<string[]>(currentRoles);
  const [marketIds, setMarketIds] = useState<string[]>(currentMarkets);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const roleOptions = rolesFor(roles, p.brand_id, p.kind);
  const superRole = roles.find((r) => r.key === "super_admin");
  const managers = people.filter((x) => x.kind === "staff" && x.brand_id === p.brand_id && x.id !== p.id);

  async function save() {
    setError(null);
    try {
      const upd = await supabase
        .from("profiles")
        .update({ display_name: displayName.trim() || null, status, manager_id: managerId || null })
        .eq("id", p.id);
      if (upd.error) throw new Error(upd.error.message);
      const addRoles = roleIds.filter((r) => !currentRoles.includes(r));
      const delRoles = currentRoles.filter((r) => !roleIds.includes(r));
      if (addRoles.length) {
        const r = await supabase.from("user_roles").insert(addRoles.map((role_id) => ({ profile_id: p.id, role_id })));
        if (r.error) throw new Error(r.error.message);
      }
      if (delRoles.length) {
        const r = await supabase.from("user_roles").delete().eq("profile_id", p.id).in("role_id", delRoles);
        if (r.error) throw new Error(r.error.message);
      }
      const addM = marketIds.filter((m) => !currentMarkets.includes(m));
      const delM = currentMarkets.filter((m) => !marketIds.includes(m));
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
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      void reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Link to="/admin/admin/users" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        Users
      </Link>
      <PageHeader
        title={p.display_name || p.full_name || p.email}
        description={`${p.email} · ${p.brand_id === "webstix" ? "WebStix" : "Midwest"} ${p.kind} · added ${formatDate(p.created_at)}`}
        actions={
          canManage ? <Button onClick={() => void save()}>{saved ? "Saved" : "Save changes"}</Button> : undefined
        }
      />
      <ErrorNote error={error} />
      <Card>
        <CardHeader title="Profile" />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="dn">Display name</Label>
            <Input id="dn" disabled={!canManage} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st">Status</Label>
            <Select
              id="st"
              disabled={!canManage || p.id === me.id}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="invited">Invited</option>
              <option value="active">Active</option>
              <option value="deactivated">Deactivated</option>
            </Select>
          </div>
          {p.kind === "staff" && (
            <div className="space-y-1.5">
              <Label htmlFor="mg">Manager</Label>
              <Select id="mg" disabled={!canManage} value={managerId} onChange={(e) => setManagerId(e.target.value)}>
                <option value="">None</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name || m.full_name || m.email}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </Card>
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
          {canManage ? (
            <CheckList
              items={roleOptions}
              selected={roleIds}
              onChange={setRoleIds}
              disabled={(r) => r.id === superRole?.id && !me.is_super_admin}
            />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {roles
                .filter((r) => roleIds.includes(r.id))
                .map((r) => (
                  <Badge key={r.id} tone="brand">
                    {r.name}
                  </Badge>
                ))}
            </div>
          )}
        </div>
      </Card>
      {p.kind === "staff" && p.brand_id === "midwest" && (
        <Card>
          <CardHeader title="Markets" description="Midwest staff only see data from their markets." />
          <div className="p-5">
            <CheckList
              items={marketsFor(markets, "midwest")}
              selected={marketIds}
              onChange={canManage ? setMarketIds : () => {}}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
