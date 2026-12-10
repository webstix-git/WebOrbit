import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { api, STATUS_LABEL, type Estimate, type EstimateStatus, type Org } from "../api";
import { loadLookups, personName, placeOf, totalsOf, when } from "../data";
import { money } from "../lib/pricing";

export const STATUS_TONE: Record<EstimateStatus, BadgeTone> = {
  draft: "neutral",
  sent: "amber",
  approved: "green",
  lost: "red",
};

interface Row extends Estimate {
  client: string;
  place: string;
  campaign: string;
  author: string;
  monthly: number;
  oneTime: number;
}

export default function EstimatesPage() {
  const me = useMe();
  const q = useQuery(
    async () => {
      const [estimates, lookups] = await Promise.all([api.estimates(), loadLookups()]);
      const orgs = await api.orgsByIds([
        ...new Set(estimates.map((e) => e.organization_id).filter((x): x is string => !!x)),
      ]);
      return { estimates, lookups, orgs };
    },
    [],
    { key: `seo:estimates:${me.id}` },
  );
  const { estimates = [], lookups, orgs = [] as Org[] } = q.data ?? {};
  const rows: Row[] = estimates.map((e) => {
    const t = totalsOf(e);
    return {
      ...e,
      client: orgs.find((o) => o.id === e.organization_id)?.name ?? e.name,
      place: placeOf(lookups, e.brand_id, e.market_id),
      campaign: lookups?.campaigns.find((c) => c.id === e.campaign_id)?.name ?? "—",
      author: personName(lookups, e.created_by),
      monthly: t.monthly,
      oneTime: t.oneTime,
    };
  });
  const places = [...new Set(rows.map((r) => r.place))].toSorted();

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Client / estimate",
      sortValue: (r) => r.client,
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {r.client}
          </Link>
          <span className="block text-xs text-ink-500">
            {r.code}
            {r.client !== r.name ? ` · ${r.name}` : ""}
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
      render: (r) => <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>,
    },
    { key: "author", header: "Created by", sortValue: (r) => r.author, render: (r) => r.author },
    {
      key: "created",
      header: "Created",
      sortValue: (r) => r.created_at,
      render: (r) => when(r.created_at, me.timezone),
    },
    {
      key: "monthly",
      header: "Monthly",
      align: "right",
      sortValue: (r) => r.monthly,
      render: (r) => (
        <span className="tabular-nums">
          {money(r.monthly)}
          {r.oneTime > 0 && <span className="block text-xs text-ink-500">+ {money(r.oneTime)} one-time</span>}
        </span>
      ),
    },
  ];
  const filters: FilterDef<Row>[] = [
    { key: "mine", label: "Mine", match: (r) => r.created_by === me.id },
    {
      key: "status",
      label: "Status",
      options: (Object.keys(STATUS_LABEL) as EstimateStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] })),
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
        title="Estimates"
        description={`${estimates.length} estimate${estimates.length === 1 ? "" : "s"}`}
        primaryAction={
          <Can perm="seo_projects.create">
            <LinkButton to="new">
              <Plus />
              New estimate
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
        searchText={(r) => `${r.code} ${r.name} ${r.client}`}
        searchPlaceholder="Search name or estimate number"
        defaultSort={{ key: "created", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No estimates yet."
      />
    </div>
  );
}
