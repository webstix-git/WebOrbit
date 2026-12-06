import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Dialog } from "@/components/ui/dialog";
import { daysUntil } from "@/lib/utils";
import { api, cleanDomainName, type OrgOption } from "../api";
import { DomainFields, domainProblem, emptyDomain, ExpiryBadge } from "./domain-form";

const EXPIRY = {
  "": "Any expiry",
  expired: "Expired",
  "30": "Expires in 30 days",
  "90": "Expires in 90 days",
  unknown: "No expiry date",
} as const;

export default function DomainsPage() {
  const [params, setParams] = useSearchParams();
  const client = params.get("client") ?? "";
  const q = useQuery(() => Promise.all([api.domains(), api.organizations()]), []);
  const [search, setSearch] = useState("");
  const [expiry, setExpiry] = useState<keyof typeof EXPIRY>("");
  const [creating, setCreating] = useState(false);
  const [domains, orgs] = q.data ?? [[], []];
  const orgName = useMemo(() => new Map(orgs.map((o) => [o.id, o.name])), [orgs]);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return domains.filter((d) => {
      if (client && d.organization_id !== client) return false;
      if (s && !`${d.name} ${orgName.get(d.organization_id) ?? ""} ${d.registrar ?? ""}`.toLowerCase().includes(s))
        return false;
      if (!expiry) return true;
      if (expiry === "unknown") return !d.expires_on;
      if (!d.expires_on) return false;
      const days = daysUntil(d.expires_on);
      return expiry === "expired" ? days < 0 : days >= 0 && days <= Number(expiry);
    });
  }, [domains, orgName, client, search, expiry]);

  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title={client ? `Domains · ${orgName.get(client) ?? "client"}` : "Domains"}
        description={`${rows.length} of ${domains.length} domains`}
        actions={
          <Can perm="domains.create">
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              Add domain
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <Input
            className="pl-9"
            placeholder="Search domain, client or registrar"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          className="w-52"
          aria-label="Client"
          value={client}
          onChange={(e) => setParams(e.target.value ? { client: e.target.value } : {})}
        >
          <option value="">All clients</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
        <Select
          className="w-48"
          aria-label="Expiry"
          value={expiry}
          onChange={(e) => setExpiry(e.target.value as keyof typeof EXPIRY)}
        >
          {Object.entries(EXPIRY).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <ErrorNote error={q.error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Domain</th>
              <th className="px-4 py-2.5 font-medium">Client</th>
              <th className="px-4 py-2.5 font-medium">Registrar</th>
              <th className="px-4 py-2.5 font-medium">Expires</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((d) => (
              <tr key={d.id} className="hover:bg-ink-50/60">
                <td className="px-4 py-2.5">
                  <Link to={`/admin/domains/${d.id}`} className="font-medium text-ink-900 hover:underline">
                    {d.name}
                  </Link>
                  {d.status !== "active" && (
                    <span className="ml-2 text-xs text-ink-500">({d.status.replace("_", " ")})</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-ink-700">
                  <Link to={`/admin/clients/${d.organization_id}`} className="hover:underline">
                    {orgName.get(d.organization_id) ?? "—"}
                  </Link>
                </td>
                <td className="px-4 py-2.5 text-ink-700">{d.registrar ?? "—"}</td>
                <td className="px-4 py-2.5">
                  <ExpiryBadge date={d.expires_on} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                  {domains.length === 0 ? "No domains yet." : "No domains match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      {creating && <NewDomainDialog orgs={orgs} clientId={client} onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewDomainDialog({ orgs, clientId, onClose }: { orgs: OrgOption[]; clientId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(emptyDomain(clientId));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    const v = { ...value, name: cleanDomainName(value.name) };
    const problem = domainProblem(v);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const { id } = await api.create({
        ...v,
        registrar: v.registrar?.trim() || null,
        dns_provider: v.dns_provider?.trim() || null,
        notes: v.notes?.trim() || null,
      });
      navigate(`/admin/domains/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Add domain"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            Add domain
          </Button>
        </>
      }
    >
      <ErrorNote error={error} />
      <DomainFields value={value} onChange={setValue} organizations={orgs} />
    </Dialog>
  );
}
