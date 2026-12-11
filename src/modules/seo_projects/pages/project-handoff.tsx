import { useParams } from "react-router-dom";
import { FileSpreadsheet, Layers, MessagesSquare } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "../api";
import { SectionHead } from "../components/investment";
import { EstimateSummary } from "../components/estimate-summary";
import { loadLookups, placeOf, totalsOf } from "../data";
import { monthLabel, price } from "../lib/pricing";

/**
 * One project, for the hand-off: what was sold and the contract. Messages, reports and people come with the
 * project workspace, which is designed next.
 */
export default function ProjectHandoff() {
  const { id = "" } = useParams();
  const q = useQuery(async () => {
    const order = await api.order(id);
    const [e, lookups] = await Promise.all([api.estimate(order.estimate_id), loadLookups()]);
    const orgs = await api.orgsByIds(e.organization_id ? [e.organization_id] : []);
    return { order, e, lookups, client: orgs[0]?.name ?? order.name };
  }, [id]);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, e, lookups, client } = q.data;
  const totals = totalsOf(e);
  const place = placeOf(lookups, e.brand_id, e.market_id);
  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects/projects"
        backLabel="Projects"
        eyebrow={
          <>
            <Badge tone="green">Active</Badge>
            <span>
              {order.code}
              {place ? ` · ${place}` : ""}
            </span>
          </>
        }
        title={client}
        subtitle={e.domain || undefined}
        mode="view"
        extra={
          <LinkButton variant="outline" to={`/admin/seo_projects/${e.id}`}>
            <FileSpreadsheet />
            View {e.code}
          </LinkButton>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <section className="ui-card flex flex-col items-center px-6 py-10 text-center">
            <span className="ui-summary-icon grid size-12 place-items-center rounded-xl bg-brand-600 text-white">
              <MessagesSquare className="size-5" />
            </span>
            <h2 className="mt-3.5 font-display text-xl font-bold text-ink-900">Messages, monthly reports and people</h2>
            <p className="mt-1 max-w-[52ch] text-sm text-ink-500">
              The project workspace is the next screen we design. This page shows what was sold, so the hand-off is
              clear.
            </p>
          </section>
          <section className="ui-card p-5">
            <SectionHead
              icon={Layers}
              title="What was sold"
              description={`Starts ${monthLabel(e.start_month, 0, "long")}`}
            />
            <ul className="divide-y divide-ink-100">
              {e.seo_estimate_items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink-900">{i.product_name}</p>
                    <p className="text-xs text-ink-500">
                      {i.billing_type === "monthly" ? `${i.term_months} months` : "One time"}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink-900">
                    {price(i.retail_price)}
                    {i.billing_type === "monthly" ? "/mo" : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <EstimateSummary
          className="xl:sticky xl:top-28"
          title="Contract"
          monthly={totals.monthly}
          lines={[{ label: "Contract total", value: price(totals.contractTotal), strong: true }]}
        />
      </div>
    </div>
  );
}
