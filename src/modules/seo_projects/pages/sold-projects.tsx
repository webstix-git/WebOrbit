import { Link } from "react-router-dom";
import { Rocket } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { api } from "../api";
import { OrgAvatar } from "../components/org-avatar";
import { loadLookups, placeOf, totalsOf } from "../data";
import { monthLabel, price } from "../lib/pricing";

interface Row {
  id: string;
  client: string;
  code: string;
  estimate: string;
  place: string;
  start: string;
  monthly: number;
  approvedAt: string;
}

/** Projects: what approved estimates turned into, newest first. The project workspace comes later. */
export default function SoldProjects() {
  const me = useMe();
  const q = useQuery(
    async () => {
      const [estimates, lookups] = await Promise.all([api.estimates(), loadLookups()]);
      const sold = estimates.filter((e) => e.status === "approved" && e.seo_orders);
      const orgs = await api.orgsByIds([
        ...new Set(sold.map((e) => e.organization_id).filter((x): x is string => !!x)),
      ]);
      return sold
        .toSorted((a, b) => (b.approved_at ?? "").localeCompare(a.approved_at ?? ""))
        .map<Row>((e) => ({
          id: e.seo_orders!.id,
          client: orgs.find((o) => o.id === e.organization_id)?.name ?? e.name,
          code: e.seo_orders!.code,
          estimate: e.code,
          place: placeOf(lookups, e.brand_id, e.market_id),
          start: e.start_month,
          monthly: totalsOf(e).monthly,
          approvedAt: e.approved_at ?? e.updated_at,
        }));
    },
    [],
    { key: `seo:sold:${me.id}` },
  );
  const rows = q.data ?? [];
  const hasMarkets = rows.some((r) => r.place);
  const columns: Column<Row>[] = [
    {
      key: "client",
      header: "Project",
      sortValue: (r) => r.client,
      render: (r) => (
        <span className="flex items-center gap-3">
          <OrgAvatar name={r.client} />
          <span className="min-w-0">
            <Link to={r.id} className="block truncate font-semibold text-ink-900 hover:underline">
              {r.client}
            </Link>
            <span className="block text-xs text-ink-500">
              {r.code} · from {r.estimate}
            </span>
          </span>
        </span>
      ),
    },
    { key: "place", header: "Market", hidden: !hasMarkets, sortValue: (r) => r.place, render: (r) => r.place },
    { key: "start", header: "Started", sortValue: (r) => r.start, render: (r) => monthLabel(r.start, 0, "long") },
    {
      key: "monthly",
      header: "Monthly",
      align: "right",
      sortValue: (r) => r.monthly,
      render: (r) => <span className="font-semibold tabular-nums text-ink-900">{price(r.monthly)}/mo</span>,
    },
  ];
  return (
    <div>
      <PageHeader title="Projects" description="SEO work in progress for approved estimates." />
      {!q.loading && !q.error && rows.length === 0 ? (
        <div className="ui-card flex flex-col items-center gap-3 px-6 py-14 text-center">
          <span className="ui-section-icon grid size-12 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600">
            <Rocket className="size-5" />
          </span>
          <h2 className="font-display text-lg font-bold text-ink-900">No projects yet</h2>
          <p className="text-sm text-ink-500">A project starts when a client approves an estimate.</p>
          <LinkButton variant="outline" to="/admin/seo_projects">
            Go to Estimates
          </LinkButton>
        </div>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          rowKey={(r) => r.id}
          rowHref={(r) => r.id}
          stackOnPhone
          loading={q.loading}
          error={q.error}
          emptyText="No projects yet."
        />
      )}
    </div>
  );
}
