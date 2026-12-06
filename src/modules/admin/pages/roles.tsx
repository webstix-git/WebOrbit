import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";
import { modules as registry } from "@/platform/modules/registry";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Area, BrandId, PermissionScope } from "@/platform/types";
import { api, type RolePermissionRow } from "../api";

const SCOPES: { value: PermissionScope | ""; label: string }[] = [
  { value: "", label: "—" },
  { value: "own", label: "Own" },
  { value: "team", label: "Team" },
  { value: "market", label: "Market" },
  { value: "all", label: "All" },
];

export default function RolesPage() {
  const base = useQuery(() => Promise.all([api.roles(), api.permissions()]), []);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const roles = base.data?.[0] ?? [];
  const role = roles.find((r) => r.id === roleId) ?? roles[0];
  const grants = useQuery(
    () => (role ? api.rolePermissions(role.id) : Promise.resolve([] as RolePermissionRow[])),
    [role?.id],
  );
  const [error, setError] = useState<string | null>(null);

  const byModule = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of base.data?.[1] ?? []) map.set(p.module_id, [...(map.get(p.module_id) ?? []), p.action]);
    return [...map.entries()];
  }, [base.data]);

  if (base.loading && !base.data) return <PageSpinner />;

  async function setScope(module_id: string, action: string, scope: PermissionScope | "") {
    if (!role) return;
    setError(null);
    const res =
      scope === ""
        ? await supabase.from("role_permissions").delete().match({ role_id: role.id, module_id, action })
        : await supabase.from("role_permissions").upsert({ role_id: role.id, module_id, action, scope });
    if (res.error) setError(res.error.message);
    void grants.reload();
  }

  const groups = (["webstix", "midwest"] as BrandId[]).flatMap((b) =>
    (["admin", "portal"] as Area[]).map((a) => ({
      b,
      a,
      items: roles.filter((r) => r.brand_id === b && r.area === a),
    })),
  );

  return (
    <div>
      <PageHeader
        title="Roles & permissions"
        description="Tick what each role may do. Scope: own records, their team, their markets, or all."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            New role
          </Button>
        }
      />
      <ErrorNote error={error ?? base.error ?? grants.error} />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <Card className="h-fit p-2">
          {groups.map(
            (g) =>
              g.items.length > 0 && (
                <div key={`${g.b}-${g.a}`} className="mb-2">
                  <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                    {g.b === "webstix" ? "WebStix" : "Midwest"} · {g.a === "admin" ? "Staff" : "Customers"}
                  </p>
                  {g.items.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRoleId(r.id)}
                      className={cn(
                        "block w-full rounded-md px-2 py-1.5 text-left text-sm",
                        r.id === role?.id ? "bg-brand-50 font-medium text-brand-700" : "text-ink-700 hover:bg-ink-50",
                      )}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
              ),
          )}
        </Card>
        {role && (
          <Card className="overflow-x-auto">
            <CardHeader
              title={role.name}
              description={role.description ?? undefined}
              action={
                role.key === "super_admin" ? (
                  <Badge tone="brand">Has every permission</Badge>
                ) : role.is_system ? (
                  <Badge>System role</Badge>
                ) : undefined
              }
            />
            <table className="w-full text-sm">
              <thead className="bg-ink-50 text-left text-xs text-ink-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Module</th>
                  <th className="px-4 py-2 font-medium">Action</th>
                  <th className="px-4 py-2 font-medium">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {byModule.map(([mod, actions]) =>
                  actions.map((action, i) => {
                    const g = grants.data?.find((x) => x.module_id === mod && x.action === action);
                    return (
                      <tr key={`${mod}.${action}`}>
                        <td className="px-4 py-2 font-medium text-ink-800">
                          {i === 0 ? (registry.find((m) => m.id === mod)?.name ?? mod) : ""}
                        </td>
                        <td className="px-4 py-2 text-ink-600">
                          <code className="text-xs">{action}</code>
                        </td>
                        <td className="px-4 py-1.5">
                          <Select
                            className="h-8 w-28"
                            disabled={role.key === "super_admin"}
                            value={g?.scope ?? ""}
                            onChange={(e) => void setScope(mod, action, e.target.value as PermissionScope | "")}
                          >
                            {SCOPES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </Select>
                        </td>
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </Card>
        )}
      </div>
      {adding && (
        <NewRoleDialog
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            setRoleId(id);
            void base.reload();
          }}
        />
      )}
    </div>
  );
}

function NewRoleDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState<BrandId>("webstix");
  const [area, setArea] = useState<Area>("admin");
  const [error, setError] = useState<string | null>(null);
  async function create() {
    const key = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (!key) return setError("Enter a name");
    const { data, error } = await supabase
      .from("roles")
      .insert({ key, name: name.trim(), brand_id: brand, area })
      .select("id")
      .single();
    if (error) return setError(error.message);
    onCreated(data.id as string);
  }
  return (
    <Dialog
      title="New role"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void create()}>Create role</Button>
        </>
      }
    >
      <div className="space-y-1.5">
        <Label htmlFor="rn">Name</Label>
        <Input id="rn" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rb">Company</Label>
          <Select id="rb" value={brand} onChange={(e) => setBrand(e.target.value as BrandId)}>
            <option value="webstix">WebStix</option>
            <option value="midwest">Midwest</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ra">For</Label>
          <Select id="ra" value={area} onChange={(e) => setArea(e.target.value as Area)}>
            <option value="admin">Staff (/admin)</option>
            <option value="portal">Customers (/portal)</option>
          </Select>
        </div>
      </div>
      <ErrorNote error={error} />
    </Dialog>
  );
}
