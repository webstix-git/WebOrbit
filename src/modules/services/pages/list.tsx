import { Link, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { daysUntil, formatDate } from "@/lib/utils";
import { api, CYCLE_LABEL, money, type ClientService } from "../api";
import { CS_STATUS } from "./service-form";

const DUE = [
  { value: "overdue", label: "Renewal overdue" },
  { value: "30", label: "Renews in 30 days" },
  { value: "90", label: "Renews in 90 days" },
];
const STATUS_TONE = { active: "green", paused: "amber", cancelled: "neutral" } as const;

function dueMatch(r: ClientService, v: string) {
  if (!r.next_renewal_on) return false;
  const days = daysUntil(r.next_renewal_on);
  return v === "overdue" ? days < 0 : days >= 0 && days <= Number(v);
}
/** Active recurring income per month (annual counted as 1/12). */
function monthlyTotal(rows: ClientService[]) {
  return rows
    .filter((r) => r.status === "active" && r.price !== null)
    .reduce(
      (sum, r) => sum + (r.billing_cycle === "monthly" ? r.price! : r.billing_cycle === "annual" ? r.price! / 12 : 0),
      0,
    );
}

export default function ClientServicesPage() {
  const [params] = useSearchParams();
  const client = params.get("client") ?? "";
  const q = useQuery(() => Promise.all([api.clientServices(), api.organizations(), api.services(), api.domains()]), []);
  const [rows, orgs, services, domains] = q.data ?? [[], [], [], []];
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const svcName = new Map(services.map((s) => [s.id, s.name]));
  const domainName = new Map(domains.map((d) => [d.id, d.name]));

  const columns: Column<ClientService>[] = [
    {
      key: "client",
      header: "Client",
      sortValue: (r) => orgName.get(r.organization_id),
      render: (r) => (
        <Link to={`/admin/clients/${r.organization_id}`} className="text-ink-900 hover:underline">
          {orgName.get(r.organization_id) ?? "—"}
        </Link>
      ),
    },
    {
      key: "service",
      header: "Service",
      sortValue: (r) => svcName.get(r.service_id),
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {svcName.get(r.service_id)}
          </Link>
          {r.domain_id && <span className="block text-xs text-ink-500">{domainName.get(r.domain_id)}</span>}
        </>
      ),
    },
    { key: "cycle", header: "Billing", sortValue: (r) => r.billing_cycle, render: (r) => CYCLE_LABEL[r.billing_cycle] },
    {
      key: "price",
      header: "Price",
      align: "right",
      sortValue: (r) => r.price,
      render: (r) => money(r.price, r.currency),
    },
    {
      key: "renewal",
      header: "Next renewal",
      sortValue: (r) => r.next_renewal_on,
      render: (r) => {
        if (!r.next_renewal_on) return <span className="text-ink-400">—</span>;
        const days = daysUntil(r.next_renewal_on);
        return (
          <span className={days < 0 ? "font-medium text-brand-700" : days <= 30 ? "text-amber-700" : undefined}>
            {formatDate(r.next_renewal_on)}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => <Badge tone={STATUS_TONE[r.status]}>{CS_STATUS[r.status]}</Badge>,
    },
  ];
  const filters: FilterDef<ClientService>[] = [
    {
      key: "client",
      label: "Client",
      options: orgs.map((o) => ({ value: o.id, label: o.name })),
      match: (r, v) => r.organization_id === v,
    },
    {
      key: "service",
      label: "Service",
      options: services.map((s) => ({ value: s.id, label: s.name })),
      match: (r, v) => r.service_id === v,
    },
    { key: "due", label: "Renewal", options: DUE, match: dueMatch },
    {
      key: "status",
      label: "Status",
      options: Object.entries(CS_STATUS).map(([value, label]) => ({ value, label })),
      match: (r, v) => r.status === v,
    },
  ];

  return (
    <div>
      <PageHeader
        title={client ? `Services · ${orgName.get(client) ?? "client"}` : "Client services"}
        description="Services each client has, with billing and renewals"
        primaryAction={
          <Can perm="services.create">
            <LinkButton to={client ? `new?client=${client}` : "new"}>
              <Plus />
              New client service
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        rowHref={(r) => r.id}
        searchText={(r) =>
          `${orgName.get(r.organization_id) ?? ""} ${svcName.get(r.service_id) ?? ""} ${r.domain_id ? (domainName.get(r.domain_id) ?? "") : ""}`
        }
        searchPlaceholder="Search client, service or domain"
        defaultSort={{ key: "renewal", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No client services yet."
        footer={(shown) =>
          `${shown.length} service${shown.length === 1 ? "" : "s"} · about ${money(monthlyTotal(shown))} a month recurring`
        }
      />
    </div>
  );
}
