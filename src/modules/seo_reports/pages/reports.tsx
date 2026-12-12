import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Plus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { OrgAvatar } from "@/modules/seo_projects/components/org-avatar";
import { ReportDialog, saveReport } from "@/modules/seo_projects/components/report-dialog";
import { shortDate, todayIn } from "@/modules/seo_projects/lib/project";
import { loadReports, type ReportRow, type ReportState } from "../data";

const FILTERS = ["all", "late", "due", "shared"] as const;
type Filter = (typeof FILTERS)[number];

const STATE: Record<ReportState, { label: string; cls: string }> = {
  late: { label: "Late", cls: "bg-red-50 text-red-700" },
  due: { label: "Due", cls: "bg-amber-50 text-amber-800" },
  shared: { label: "Shared", cls: "bg-emerald-50 text-emerald-700" },
  opened: { label: "Opened", cls: "bg-brand-50 text-brand-700" },
};

/** SEO Reports: the monthly report of every active SEO project, late ones first. */
export default function Reports() {
  const me = useMe();
  const toast = useToast();
  const [now] = useState(() => new Date());
  const today = todayIn(me.timezone, now);
  const q = useQuery(() => loadReports(me.timezone, now), [], { key: `seo:reports:${me.id}` });
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState<ReportRow | null>(null);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  const rows = (d?.rows ?? []).filter(
    (r) =>
      filter === "all" || (filter === "shared" ? r.state === "shared" || r.state === "opened" : r.state === filter),
  );
  const count = (f: Filter) =>
    (d?.rows ?? []).filter((r) => f === "all" || (f === "shared" ? !!r.url : r.state === f)).length;

  const columns: Column<ReportRow>[] = [
    {
      key: "client",
      header: "Project",
      sortValue: (r) => r.client,
      render: (r) => (
        <span className="flex items-center gap-3">
          <OrgAvatar name={r.client} />
          <span className="min-w-0">
            <Link
              to={`/admin/seo_projects/projects/${r.orderId}`}
              className="block truncate font-semibold text-ink-900 hover:underline"
            >
              {r.client}
            </Link>
            <span className="block text-xs text-ink-500">{r.code}</span>
          </span>
        </span>
      ),
    },
    { key: "month", header: "Month", sortValue: (r) => r.month, render: (r) => r.monthText },
    {
      key: "state",
      header: "Status",
      sortValue: (r) => r.state,
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", STATE[r.state].cls)}>
            {STATE[r.state].label}
          </span>
          <span className="text-ink-600">
            {r.state === "late"
              ? `${r.daysLate} day${r.daysLate === 1 ? "" : "s"} late`
              : r.state === "due"
                ? `Due ${shortDate(r.due, today)}`
                : ""}
          </span>
        </span>
      ),
    },
    {
      key: "shared",
      header: "Shared by · opened",
      render: (r) =>
        r.url ? (
          <span className="block text-sm text-ink-700">
            {r.sharedBy ? `${r.sharedBy}, ` : ""}
            {r.sharedAt ? shortDate(r.sharedAt, today) : ""}
            <span className="block text-xs text-ink-500">
              {r.openedBy ? `Opened by ${r.openedBy} · ${shortDate(r.openedAt!, today)}` : "Not opened yet"}
            </span>
          </span>
        ) : (
          <span className="text-sm text-ink-500">Not shared</span>
        ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (r) =>
        r.url ? (
          <a
            href={r.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
          >
            Open report
            <ExternalLink className="size-3.5" />
          </a>
        ) : (
          <Button size="sm" variant={r.state === "late" ? "primary" : "outline"} onClick={() => setAdding(r)}>
            <Plus />
            Add report
          </Button>
        ),
    },
  ];

  const stats: [string, React.ReactNode, boolean?][] = [
    ["Late", d?.late ?? "–", !!d?.late],
    ["Due in 10 days", d?.dueSoon ?? "–"],
    ["Shared this month", d?.sharedThisMonth ?? "–"],
    ["Opened by the client", d ? `${d.openedShare.opened} of ${d.openedShare.shared}` : "–"],
  ];

  return (
    <div>
      <PageHeader
        title="SEO Reports"
        description="The monthly report of every active SEO project. Reports are due by the 5th of the next month."
      />
      <dl className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(([k, v, bad]) => (
          <div key={k} className="ui-card p-5">
            <dt className="text-sm text-ink-500">{k}</dt>
            <dd
              className={cn(
                "mt-1 font-display text-3xl font-extrabold tracking-tight tabular-nums",
                bad ? "text-red-700" : "text-ink-900",
              )}
            >
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <Tabs
        className="mb-4"
        items={[
          { value: "all", label: "All", count: count("all") },
          { value: "late", label: "Late", count: count("late") },
          { value: "due", label: "Due", count: count("due") },
          { value: "shared", label: "Shared", count: count("shared") },
        ]}
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
      />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.key}
        stackOnPhone
        loading={q.loading}
        error={q.error}
        emptyText={filter === "late" ? "No late reports. Every client has their results." : "No reports to show."}
      />
      {adding && (
        <ReportDialog
          orderId={adding.orderId}
          month={adding.month}
          busy={busy}
          onClose={() => setAdding(null)}
          onSave={async (r) => {
            setBusy(true);
            try {
              await saveReport(adding.orderId, r);
              toast.success(`${adding.client}: report added. They can open it in the portal.`);
              setAdding(null);
              await q.reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
