import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarClock, Rocket, X } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Button, LinkButton } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { OrgAvatar } from "../components/org-avatar";
import { loadLookups, placeOf, totalsOf } from "../data";
import { ago } from "../lib/flow";
import { price } from "../lib/pricing";
import { projectNext, schedule, termOf, todayIn, type NextTone } from "../lib/project";

interface Row {
  id: string;
  client: string;
  code: string;
  estimate: string;
  place: string;
  completed: boolean;
  /** Month of the contract (0 before it starts) and its length. */
  current: number;
  term: number;
  startLabel: string;
  late: number;
  next: string;
  tone: NextTone;
  monthly: number;
  approvedAt: string;
}

const SHOW = ["active", "completed", "all"] as const;
type Show = (typeof SHOW)[number];

/** Progress through the contract: "Month 4 of 12" and a thin bar. */
function Progress({ r }: { r: Row }) {
  if (r.completed) return <span className="text-sm text-ink-600">Completed</span>;
  if (!r.current) return <span className="text-sm text-ink-600">Starts {r.startLabel}</span>;
  return (
    <span className="block min-w-28">
      <span className="text-sm text-ink-800 tabular-nums">
        Month {r.current} of {r.term}
      </span>
      <span className="ui-progress mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(r.current / r.term) * 100}%` }} />
      </span>
    </span>
  );
}

/** Projects: the SEO work that approved estimates turned into. Late monthly reports come first. */
export default function SoldProjects() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [now] = useState(() => new Date());
  const today = todayIn(me.timezone, now);
  const q = useQuery(
    async () => {
      const [orders, estimates, lookups] = await Promise.all([api.orders(), api.estimates(), loadLookups()]);
      const ids = orders.map((o) => o.id);
      const [orgs, reports, messages] = await Promise.all([
        api.orgsByIds([...new Set(orders.map((o) => o.organization_id).filter((x): x is string => !!x))]),
        api.reportDates(ids),
        api.lastMessages(ids),
      ]);
      return { orders, estimates, lookups, orgs, reports, messages };
    },
    [],
    { key: `seo:projects:${me.id}` },
  );

  const rows: Row[] = [];
  for (const o of q.data?.orders ?? []) {
    const e = q.data!.estimates.find((x) => x.id === o.estimate_id);
    if (!e) continue;
    const term = termOf(e.seo_estimate_items);
    const completed = o.status === "completed";
    const completedOn = o.updated_at.slice(0, 10);
    const s = schedule({
      start: e.start_month,
      term,
      today,
      reportDates: q.data!.reports.filter((r) => r.order_id === o.id).map((r) => r.report_date),
      completedOn: completed ? completedOn : null,
    });
    const threads = q.data!.messages.filter((m) => m.order_id === o.id);
    const last =
      threads
        .map((t) => t.last_activity_at)
        .toSorted()
        .at(-1) ?? null;
    const next = projectNext({
      completed,
      completedOn,
      s,
      start: e.start_month,
      messages: threads.length,
      lastMessage: last ? ago(last, now.getTime()) : "",
      today,
    });
    rows.push({
      id: o.id,
      client: q.data!.orgs.find((g) => g.id === o.organization_id)?.name ?? o.name ?? e.name,
      code: o.code,
      estimate: e.code,
      place: placeOf(q.data!.lookups, o.brand_id, o.market_id),
      completed,
      current: s.current,
      term,
      startLabel: new Date(`${e.start_month.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      late: completed ? 0 : s.late.length,
      next: next.text,
      tone: next.tone,
      monthly: totalsOf(e).monthly,
      approvedAt: e.approved_at ?? o.created_at,
    });
  }
  // Late reports first, then the newest projects.
  rows.sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || b.approvedAt.localeCompare(a.approvedAt));

  const show: Show = SHOW.includes(params.get("show") as Show) ? (params.get("show") as Show) : "active";
  const lateOnly = params.get("late") === "1";
  const setParam = (k: string, v: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (v) next.set(k, v);
        else next.delete(k);
        return next;
      },
      { replace: true },
    );
  const count = (s: Show) => rows.filter((r) => s === "all" || r.completed === (s === "completed")).length;
  const shown = rows.filter(
    (r) => (show === "all" || r.completed === (show === "completed")) && (!lateOnly || r.late > 0),
  );
  const lateProjects = rows.filter((r) => r.late > 0);
  const lateReports = lateProjects.reduce((n, r) => n + r.late, 0);
  const hasMarkets = new Set(rows.map((r) => r.place).filter(Boolean)).size > 1;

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
    {
      key: "progress",
      header: "Progress",
      sortValue: (r) => (r.completed ? 2 : r.current / r.term),
      render: (r) => <Progress r={r} />,
    },
    {
      key: "next",
      header: "What is next",
      sortValue: (r) => r.next,
      render: (r) => (
        <span
          className={cn(
            "text-sm",
            r.tone === "late"
              ? "ui-late font-semibold text-amber-800"
              : r.tone === "done"
                ? "text-ink-500"
                : "text-ink-700",
          )}
        >
          {r.next}
        </span>
      ),
    },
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
      <PageHeader
        title="Projects"
        description="SEO work for approved estimates: messages, monthly reports and people."
      />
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
        <>
          {lateReports > 0 && (
            <section className="ui-attention mb-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink-900">
                <AlertTriangle className="size-4" />
                Needs your attention
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="ui-attention-icon grid size-9 shrink-0 place-items-center rounded-xl bg-amber-200 text-amber-900">
                  <CalendarClock className="size-4" />
                </span>
                <p className="min-w-0 flex-1 basis-[calc(100%-3rem)] text-sm text-ink-700 sm:basis-0">
                  <strong className="font-semibold text-ink-900">
                    {lateReports} monthly {lateReports === 1 ? "report is" : "reports are"} late.
                  </strong>{" "}
                  {lateProjects.length === 1
                    ? `${lateProjects[0].client} is waiting for results.`
                    : `${lateProjects.length} clients are waiting for results.`}{" "}
                  Reports are due by the 5th of the next month.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="ui-soft-button"
                  onClick={() =>
                    setParams(
                      (p) => {
                        const next = new URLSearchParams(p);
                        next.delete("show");
                        if (lateOnly) next.delete("late");
                        else next.set("late", "1");
                        return next;
                      },
                      { replace: true },
                    )
                  }
                >
                  {lateOnly ? "Show all projects" : "Show them"}
                </Button>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <Tabs
              className="mb-4"
              items={[
                { value: "active", label: "Active", count: count("active") },
                { value: "completed", label: "Completed", count: count("completed") },
                { value: "all", label: "All", count: count("all") },
              ]}
              value={show}
              onChange={(v) => setParam("show", v === "active" ? "" : v)}
            />
            {lateOnly && (
              <span className="mb-4 inline-flex items-center gap-1 rounded-full bg-amber-100 py-1 pr-1 pl-3 text-sm text-amber-900">
                Late reports
                <button
                  type="button"
                  aria-label="Show every project, not only late reports"
                  className="grid size-6 place-items-center rounded-full hover:bg-amber-200"
                  onClick={() => setParam("late", "")}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            )}
          </div>

          <DataTable
            rows={shown}
            columns={columns}
            rowKey={(r) => r.id}
            rowHref={(r) => r.id}
            stackOnPhone
            loading={q.loading}
            error={q.error}
            emptyText={
              lateOnly
                ? "No late reports. Every client has their results."
                : show === "completed"
                  ? "No completed projects yet."
                  : "No active projects. Approved estimates become projects."
            }
          />
        </>
      )}
    </div>
  );
}
