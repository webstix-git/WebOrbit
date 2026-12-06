import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { UserPlus, Search } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { api } from "../api";
import { InviteDialog } from "./invite-dialog";

const STATUS_TONE = { active: "green", invited: "amber", deactivated: "neutral" } as const;

export default function UsersPage() {
  const q = useQuery(api.profiles, []);
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [kind, setKind] = useState("");
  const [inviting, setInviting] = useState(false);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data ?? []).filter(
      (p) =>
        (!brand || p.brand_id === brand) &&
        (!kind || p.kind === kind) &&
        (!s || `${p.full_name} ${p.display_name ?? ""} ${p.email}`.toLowerCase().includes(s)),
    );
  }, [q.data, search, brand, kind]);

  return (
    <div>
      <PageHeader
        title="Users"
        description="Staff and customer logins for both companies."
        actions={
          <Can perm="admin.manage_users">
            <Button onClick={() => setInviting(true)}>
              <UserPlus className="size-4" />
              Invite user
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <Input
            className="pl-9"
            placeholder="Search name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select className="w-40" value={brand} onChange={(e) => setBrand(e.target.value)}>
          <option value="">Both companies</option>
          <option value="webstix">WebStix</option>
          <option value="midwest">Midwest</option>
        </Select>
        <Select className="w-36" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Staff + clients</option>
          <option value="staff">Staff</option>
          <option value="client">Clients</option>
        </Select>
      </div>
      <ErrorNote error={q.error} />
      {q.loading && !q.data ? (
        <PageSpinner />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs text-ink-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-ink-50/60">
                  <td className="px-4 py-2.5">
                    <Link to={`/admin/admin/users/${p.id}`} className="flex items-center gap-3">
                      <Avatar name={p.display_name || p.full_name || p.email} size="sm" />
                      <span className="min-w-0">
                        <span className="block font-medium text-ink-900">{p.display_name || p.full_name || "—"}</span>
                        <span className="block text-xs text-ink-500">{p.email}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-ink-700">{p.brand_id === "webstix" ? "WebStix" : "Midwest"}</td>
                  <td className="px-4 py-2.5 capitalize text-ink-700">{p.kind}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={STATUS_TONE[p.status]} className="capitalize">
                      {p.status}
                    </Badge>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                    No users match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
      {inviting && (
        <InviteDialog
          onClose={() => setInviting(false)}
          onInvited={() => {
            setInviting(false);
            void q.reload();
          }}
        />
      )}
    </div>
  );
}
