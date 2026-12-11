import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { api } from "../api";
import { OrgAvatar } from "../components/org-avatar";
import { loadLookups, marketName, personName } from "../data";
import { ago, daysSince } from "../lib/flow";

interface Event {
  key: string;
  client: string;
  code: string;
  what: string;
  who: string;
  at: string;
  to: string;
}

/**
 * What changed on estimates, newest first, from the estimates' own dates (created, sent, approved, lost).
 * The full history of each estimate is in the audit log.
 */
export default function EstimateActivity() {
  const me = useMe();
  const q = useQuery(
    async () => {
      const [estimates, lookups] = await Promise.all([api.estimates(), loadLookups()]);
      const orgs = await api.orgsByIds([
        ...new Set(estimates.map((e) => e.organization_id).filter((x): x is string => !!x)),
      ]);
      const who = (id: string | null) => (id === me.id ? "You" : personName(lookups, id));
      const events: Event[] = estimates.flatMap((e) => {
        const client = orgs.find((o) => o.id === e.organization_id)?.name ?? e.name;
        const base = { client, code: e.code, to: `/admin/seo_projects/${e.id}` };
        const out: Event[] = [
          { ...base, key: `${e.id}:c`, what: "Created the estimate", who: who(e.created_by), at: e.created_at },
        ];
        if (e.status === "sent")
          out.push({ ...base, key: `${e.id}:s`, what: "Marked as sent", who: who(e.updated_by), at: e.updated_at });
        if (e.status === "lost")
          out.push({ ...base, key: `${e.id}:l`, what: "Marked lost", who: who(e.updated_by), at: e.updated_at });
        if (e.status === "approved")
          out.push({
            ...base,
            key: `${e.id}:a`,
            what: e.seo_orders ? `Approved. ${e.seo_orders.code} created` : "Approved",
            who: who(e.updated_by),
            at: e.approved_at ?? e.updated_at,
            to: e.seo_orders ? `/admin/seo_projects/projects/${e.seo_orders.id}` : base.to,
          });
        return out;
      });
      events.sort((a, b) => b.at.localeCompare(a.at));
      const markets = [...new Set(estimates.map((e) => e.market_id).filter((x): x is string => !!x))];
      return {
        events: events.slice(0, 40),
        place: markets.length === 1 ? marketName(lookups, markets[0]) : "",
        now: Date.now(),
      };
    },
    [],
    { key: `seo:activity:${me.id}` },
  );
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { events, place, now } = q.data;
  const groups: { label: string; rows: Event[] }[] = [];
  for (const ev of events) {
    const d = daysSince(ev.at, now);
    const label = d === 0 ? "Today" : d === 1 ? "Yesterday" : d < 7 ? "This week" : "Earlier";
    if (groups.at(-1)?.label !== label) groups.push({ label, rows: [] });
    groups.at(-1)!.rows.push(ev);
  }
  return (
    <div>
      <PageHeader
        title="Activity"
        description={`What changed on ${place ? `${place} ` : ""}estimates, newest first.`}
      />
      {groups.length === 0 && <div className="ui-card px-6 py-12 text-center text-sm text-ink-500">Nothing yet.</div>}
      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.label} className="ui-card p-3 sm:p-4">
            <h2 className="ui-fact-label px-2 pb-1 text-xs font-semibold text-ink-500">{g.label}</h2>
            <ul>
              {g.rows.map((ev) => (
                <li key={ev.key}>
                  <Link
                    to={ev.to}
                    className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-ink-50 focus-visible:bg-ink-50"
                  >
                    <OrgAvatar name={ev.client} />
                    <span className="min-w-0 flex-1">
                      <span className="ui-row-name block truncate font-semibold text-ink-900">
                        {ev.client} <span className="text-xs font-medium text-ink-500">{ev.code}</span>
                      </span>
                      <span className="block truncate text-sm text-ink-500">
                        {ev.what} · {ev.who}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-500">{ago(ev.at, now)}</span>
                    <ChevronRight className="size-4 shrink-0 text-ink-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
