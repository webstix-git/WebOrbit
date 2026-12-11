import { Link } from "react-router-dom";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { api, type Order, type Org } from "../api";
import { loadLookups, placeOf, totalsOf, when } from "../data";
import { money } from "../lib/pricing";

interface Row extends Order {
  client: string;
  place: string;
  campaign: string;
  monthly: number;
  estimateCode: string;
}

/** Approved estimates become SEO projects, which both companies work on. */
export default function ProjectsPage() {
  const me = useMe();
  const q = useQuery(
    async () => {
      const [orders, estimates, lookups] = await Promise.all([api.orders(), api.estimates(), loadLookups()]);
      const orgIds = [...new Set(orders.map((o) => o.organization_id).filter((x): x is string => !!x))];
      return { orders, estimates, lookups, orgs: await api.orgsByIds(orgIds) };
    },
    [],
    { key: `seo:projects:${me.id}` },
  );
  const { orders = [], estimates = [], lookups, orgs = [] as Org[] } = q.data ?? {};
  const rows: Row[] = orders.map((o) => {
    const e = estimates.find((x) => x.id === o.estimate_id);
    return {
      ...o,
      client: orgs.find((x) => x.id === o.organization_id)?.name ?? e?.name ?? "—",
      place: placeOf(lookups, o.brand_id, o.market_id),
      campaign: lookups?.campaigns.find((c) => c.id === e?.campaign_id)?.name ?? "—",
      monthly: e ? totalsOf(e).monthly : 0,
      estimateCode: e?.code ?? "",
    };
  });
  const places = [...new Set(rows.map((r) => r.place))].toSorted();

  const columns: Column<Row>[] = [
    {
      key: "client",
      header: "Client",
      sortValue: (r) => r.client,
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {r.client}
          </Link>
          <span className="block text-xs text-ink-500">
            {r.code}
            {r.estimateCode ? ` · ${r.estimateCode}` : ""}
          </span>
        </>
      ),
    },
    { key: "place", header: "Market", sortValue: (r) => r.place, render: (r) => r.place },
    { key: "campaign", header: "Campaign", sortValue: (r) => r.campaign, render: (r) => r.campaign },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => (
        <Badge tone={r.status === "active" ? "green" : "neutral"}>
          {r.status === "active" ? "Active" : "Completed"}
        </Badge>
      ),
    },
    {
      key: "created",
      header: "Started",
      sortValue: (r) => r.created_at,
      render: (r) => when(r.created_at, me.timezone),
    },
    {
      key: "monthly",
      header: "Monthly",
      align: "right",
      sortValue: (r) => r.monthly,
      render: (r) => <span className="tabular-nums">{money(r.monthly)}</span>,
    },
  ];
  const filters: FilterDef<Row>[] = [
    {
      key: "status",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "completed", label: "Completed" },
      ],
      match: (r, v) => r.status === v,
    },
    {
      key: "market",
      label: "Market",
      hidden: places.length < 2,
      options: places.map((p) => ({ value: p, label: p })),
      match: (r, v) => r.place === v,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Approved estimates become projects: messages, people and reports for each."
      />
      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        rowHref={(r) => r.id}
        searchText={(r) => `${r.code} ${r.estimateCode} ${r.client}`}
        searchPlaceholder="Search client or project number"
        defaultSort={{ key: "created", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No projects yet. Approving an estimate creates one."
      />
    </div>
  );
}
