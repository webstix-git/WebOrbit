import { Link, useParams } from "react-router-dom";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { api } from "../api";
import { Investment } from "../components/investment";
import { canSeeCost, loadLookups, personName, totalsOf } from "../data";
import { monthLabel, price } from "../lib/pricing";
import { termOf } from "../lib/project";

/** What was sold on one SEO project: the products, the month-by-month chart, and (with permission) cost and margin. Staff only. */
export default function ProjectInvestment() {
  const { id = "" } = useParams();
  const me = useMe();
  const q = useQuery(async () => {
    const [order, lookups] = await Promise.all([api.order(id), loadLookups()]);
    const [e, orgs] = await Promise.all([
      api.estimate(order.estimate_id),
      api.orgsByIds(order.organization_id ? [order.organization_id] : []),
    ]);
    const costs = canSeeCost(me) ? await api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : null;
    return { order, lookups, e, org: orgs[0] ?? null, costs };
  }, [id]);

  if (me.kind !== "staff") return <ErrorNote error="The investment is only for staff." />;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { order, lookups, e, org, costs } = q.data;
  const client = org?.name ?? order.name ?? e.name;
  const totals = totalsOf(e);
  const n = e.seo_estimate_items.length;

  return (
    <div>
      <RecordHeader
        backTo={`/admin/seo_projects/projects/${id}`}
        backLabel={client}
        title="Investment"
        subtitle={`${client} · ${n} product${n === 1 ? "" : "s"}, ${termOf(e.seo_estimate_items)} months from ${monthLabel(e.start_month, 0, "long")}`}
        mode="view"
      />
      <dl className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Monthly", price(totals.monthly)],
          ["One time", price(totals.oneTime)],
          [
            "Sold by",
            <>
              {personName(lookups, e.created_by)} ·{" "}
              <Link to={`/admin/seo_projects/${e.id}`} className="text-brand-700 hover:underline">
                {e.code}
              </Link>
            </>,
          ],
        ].map(([k, v], i) => (
          <div key={i} className="ui-card p-5">
            <dt className="text-sm text-ink-500">{k}</dt>
            <dd className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink-900 tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-5">
        <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />
      </div>
    </div>
  );
}
