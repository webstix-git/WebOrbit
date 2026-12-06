import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { useMe } from "@/platform/auth/session";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { api, type Organization } from "../api";

export default function ClientsPage() {
  const me = useMe();
  const q = useQuery(() => Promise.all([api.organizations(), api.brands(), api.markets()]), []);
  const [orgs, brands, markets] = q.data ?? [[], [], []];
  const seesBothBrands = me.kind === "staff" && me.brand_id === "webstix";
  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? id;
  const marketName = (id: string | null) => markets.find((m) => m.id === id)?.name ?? "";

  const columns: Column<Organization>[] = [
    {
      key: "name",
      header: "Client",
      sortValue: (o) => o.name,
      render: (o) => (
        <>
          <Link to={o.id} className="font-medium text-ink-900 hover:underline">
            {o.name}
          </Link>
          {o.city && <span className="block text-xs text-ink-500">{o.city}</span>}
        </>
      ),
    },
    {
      key: "brand",
      header: "Company",
      hidden: !seesBothBrands,
      sortValue: (o) => brandName(o.brand_id),
      render: (o) => brandName(o.brand_id),
    },
    {
      key: "market",
      header: "Market",
      sortValue: (o) => marketName(o.market_id),
      render: (o) => marketName(o.market_id) || "—",
    },
    {
      key: "kind",
      header: "Type",
      sortValue: (o) => o.kind,
      render: (o) => <span className="capitalize">{o.kind}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (o) => o.status,
      render: (o) => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={o.status === "active" ? "green" : "neutral"} className="capitalize">
            {o.status}
          </Badge>
          {o.needs_review && <Badge tone="amber">Needs review</Badge>}
        </span>
      ),
    },
  ];
  const filters: FilterDef<Organization>[] = [
    {
      key: "brand",
      label: "Company",
      hidden: !seesBothBrands,
      options: brands.map((b) => ({ value: b.id, label: b.name })),
      match: (o, v) => o.brand_id === v,
    },
    {
      key: "market",
      label: "Market",
      options: markets.map((m) => ({
        value: m.id,
        label: m.name,
        hint: seesBothBrands ? brandName(m.brand_id) : undefined,
      })),
      match: (o, v) => o.market_id === v,
    },
    {
      key: "status",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
      ],
      match: (o, v) => o.status === v,
    },
    {
      key: "review",
      label: `Needs review (${orgs.filter((o) => o.needs_review).length})`,
      hidden: !orgs.some((o) => o.needs_review),
      match: (o) => o.needs_review,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Clients"
        description={`${orgs.length} client${orgs.length === 1 ? "" : "s"}`}
        primaryAction={
          <Can perm="clients.create">
            <LinkButton to="new">
              <Plus />
              New client
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={orgs}
        columns={columns}
        filters={filters}
        rowKey={(o) => o.id}
        rowHref={(o) => o.id}
        searchText={(o) => `${o.name} ${o.city ?? ""} ${o.website ?? ""} ${o.phone ?? ""}`}
        searchPlaceholder="Search name, city, website or phone"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No clients yet."
      />
    </div>
  );
}
