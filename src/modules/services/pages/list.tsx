import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { daysUntil, formatDate } from "@/lib/utils";
import { api, CYCLE_LABEL, money, type ClientService } from "../api";
import { ClientServiceDialog } from "./client-service-dialog";

const DUE = {
  "": "Any renewal",
  overdue: "Renewal overdue",
  "30": "Renews in 30 days",
  "90": "Renews in 90 days",
} as const;
const STATUS_TONE = { active: "green", paused: "amber", cancelled: "neutral" } as const;

export default function ClientServicesPage() {
  const [params, setParams] = useSearchParams();
  const client = params.get("client") ?? "";
  const q = useQuery(() => Promise.all([api.clientServices(), api.organizations(), api.services(), api.domains()]), []);
  const [due, setDue] = useState<keyof typeof DUE>("");
  const [status, setStatus] = useState("active");
  const [editing, setEditing] = useState<ClientService | "new" | null>(null);
  const [rows, orgs, services, domains] = q.data ?? [[], [], [], []];
  const orgName = useMemo(() => new Map(orgs.map((o) => [o.id, o.name])), [orgs]);
  const svcName = useMemo(() => new Map(services.map((s) => [s.id, s.name])), [services]);
  const domainName = useMemo(() => new Map(domains.map((d) => [d.id, d.name])), [domains]);

  const shown = useMemo(
    () =>
      rows.filter((r) => {
        if (client && r.organization_id !== client) return false;
        if (status && r.status !== status) return false;
        if (!due) return true;
        if (!r.next_renewal_on) return false;
        const days = daysUntil(r.next_renewal_on);
        return due === "overdue" ? days < 0 : days >= 0 && days <= Number(due);
      }),
    [rows, client, status, due],
  );
  const recurring = shown.filter((r) => r.status === "active" && r.price !== null);
  const monthly = recurring.reduce(
    (sum, r) => sum + (r.billing_cycle === "monthly" ? r.price! : r.billing_cycle === "annual" ? r.price! / 12 : 0),
    0,
  );

  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title={client ? `Services · ${orgName.get(client) ?? "client"}` : "Client services"}
        description={`${shown.length} service${shown.length === 1 ? "" : "s"} · about ${money(monthly)} a month recurring`}
        actions={
          <Can perm="services.create">
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              Add service
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select
          className="w-56"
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
          aria-label="Renewal"
          value={due}
          onChange={(e) => setDue(e.target.value as keyof typeof DUE)}
        >
          {Object.entries(DUE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        <Select className="w-36" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </div>
      <ErrorNote error={q.error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Client</th>
              <th className="px-4 py-2.5 font-medium">Service</th>
              <th className="px-4 py-2.5 font-medium">Billing</th>
              <th className="px-4 py-2.5 text-right font-medium">Price</th>
              <th className="px-4 py-2.5 font-medium">Next renewal</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {shown.map((r) => {
              const days = r.next_renewal_on ? daysUntil(r.next_renewal_on) : null;
              return (
                <tr key={r.id} className="cursor-pointer hover:bg-ink-50/60" onClick={() => setEditing(r)}>
                  <td className="px-4 py-2.5">
                    <Link
                      to={`/admin/clients/${r.organization_id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-ink-900 hover:underline"
                    >
                      {orgName.get(r.organization_id) ?? "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-medium text-ink-900">{svcName.get(r.service_id)}</span>
                    {r.domain_id && <span className="block text-xs text-ink-500">{domainName.get(r.domain_id)}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-ink-700">{CYCLE_LABEL[r.billing_cycle]}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-ink-700">{money(r.price, r.currency)}</td>
                  <td className="px-4 py-2.5">
                    {r.next_renewal_on ? (
                      <span
                        className={
                          days! < 0 ? "font-medium text-brand-700" : days! <= 30 ? "text-amber-700" : "text-ink-700"
                        }
                      >
                        {formatDate(r.next_renewal_on)}
                      </span>
                    ) : (
                      <span className="text-ink-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone={STATUS_TONE[r.status]} className="capitalize">
                      {r.status}
                    </Badge>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-ink-500">
                  {rows.length === 0 ? "No client services yet." : "No services match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      {editing && (
        <ClientServiceDialog
          row={editing === "new" ? null : editing}
          clientId={client}
          orgs={orgs}
          services={services}
          domains={domains}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void q.reload();
          }}
        />
      )}
    </div>
  );
}
