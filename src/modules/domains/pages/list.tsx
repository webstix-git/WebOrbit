import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { daysUntil } from "@/lib/utils";
import { api, type Domain } from "../api";
import { DOMAIN_STATUS, ExpiryBadge } from "./domain-form";

const EXPIRY = [
  { value: "expired", label: "Expired" },
  { value: "30", label: "Expires in 30 days" },
  { value: "90", label: "Expires in 90 days" },
  { value: "unknown", label: "No expiry date" },
];

function expiryMatch(d: Domain, v: string) {
  if (v === "unknown") return !d.expires_on;
  if (!d.expires_on) return false;
  const days = daysUntil(d.expires_on);
  return v === "expired" ? days < 0 : days >= 0 && days <= Number(v);
}

export default function DomainsPage() {
  const [params] = useSearchParams();
  const client = params.get("client") ?? "";
  const q = useQuery(() => Promise.all([api.domains(), api.organizations()]), []);
  const [domains, orgs] = q.data ?? [[], []];
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));

  const columns: Column<Domain>[] = [
    {
      key: "name",
      header: "Domain",
      sortValue: (d) => d.name,
      render: (d) => (
        <Link to={d.id} className="font-medium text-ink-900 hover:underline">
          {d.name}
        </Link>
      ),
    },
    {
      key: "client",
      header: "Client",
      sortValue: (d) => orgName.get(d.organization_id),
      render: (d) => (
        <Link to={`/admin/clients/${d.organization_id}`} className="hover:underline">
          {orgName.get(d.organization_id) ?? "—"}
        </Link>
      ),
    },
    { key: "registrar", header: "Registrar", sortValue: (d) => d.registrar, render: (d) => d.registrar ?? "—" },
    { key: "status", header: "Status", sortValue: (d) => d.status, render: (d) => DOMAIN_STATUS[d.status] },
    {
      key: "expires",
      header: "Expires",
      sortValue: (d) => d.expires_on,
      render: (d) => <ExpiryBadge date={d.expires_on} />,
    },
  ];
  const filters: FilterDef<Domain>[] = [
    {
      key: "client",
      label: "Client",
      options: orgs.map((o) => ({ value: o.id, label: o.name })),
      match: (d, v) => d.organization_id === v,
    },
    {
      key: "status",
      label: "Status",
      options: Object.entries(DOMAIN_STATUS).map(([value, label]) => ({ value, label })),
      match: (d, v) => d.status === v,
    },
    { key: "expiry", label: "Expiry", options: EXPIRY, match: expiryMatch },
  ];

  return (
    <div>
      <PageHeader
        title={client ? `Domains · ${orgName.get(client) ?? "client"}` : "Domains"}
        description={`${domains.length} domain${domains.length === 1 ? "" : "s"}`}
        primaryAction={
          <Can perm="domains.create">
            <LinkButton to={client ? `new?client=${client}` : "new"}>
              <Plus />
              New domain
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={domains}
        columns={columns}
        filters={filters}
        rowKey={(d) => d.id}
        rowHref={(d) => d.id}
        searchText={(d) => `${d.name} ${orgName.get(d.organization_id) ?? ""} ${d.registrar ?? ""}`}
        searchPlaceholder="Search domain, client or registrar"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No domains yet."
      />
    </div>
  );
}
