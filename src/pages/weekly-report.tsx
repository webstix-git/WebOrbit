import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { getWeeklyReport, weekRange, type WeeklyRow } from "@/data/mock";
import { cn, formatShort } from "@/lib/utils";

type SortKey = "name" | "approvedEstimate" | "logged" | "billable" | "nonBillable" | "internalBillable";

const COLORS = {
  billable: "bg-emerald-500",
  internal: "bg-violet-500",
  non: "bg-brand-600",
};

const fmtHours = (min: number) => (min / 60).toFixed(1) + "h";

/** Total time logged always equals Billable + Non billable + Internal billable. */
const loggedOf = (r: WeeklyRow) => r.billable + r.nonBillable + r.internalBillable;

export default function WeeklyReportPage() {
  const [offset, setOffset] = React.useState(0);
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "name", dir: "asc" });

  const { start, end } = weekRange(offset);
  const rows = React.useMemo(() => getWeeklyReport(offset), [offset]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) => r.member.name.toLowerCase().includes(q) || r.member.role.toLowerCase().includes(q))
      : rows;
    const val = (r: WeeklyRow) => (sort.key === "name" ? r.member.name : sort.key === "logged" ? loggedOf(r) : r[sort.key]);
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return sort.dir === "asc" ? c : -c;
    });
  }, [rows, query, sort]);

  const totals = visible.reduce(
    (t, r) => ({
      approvedEstimate: t.approvedEstimate + r.approvedEstimate,
      billable: t.billable + r.billable,
      nonBillable: t.nonBillable + r.nonBillable,
      internalBillable: t.internalBillable + r.internalBillable,
    }),
    { approvedEstimate: 0, billable: 0, nonBillable: 0, internalBillable: 0 }
  );
  const logged = totals.billable + totals.nonBillable + totals.internalBillable;

  const label = `${start.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${end.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" }));

  const exportCsv = () => {
    const header = ["Name", "Role", "Approved Estimate (h)", "Total Time Logged (h)", "Billable (h)", "Non Billable (h)", "Internal Billable (h)"];
    const lines = visible.map((r) =>
      [r.member.name, r.member.role, r.approvedEstimate / 60, loggedOf(r) / 60, r.billable / 60, r.nonBillable / 60, r.internalBillable / 60]
        .map((v) => (typeof v === "number" ? v.toFixed(2) : `"${v.replace(/"/g, '""')}"`))
        .join(",")
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `weborbit-weekly-${start.toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav className="mb-1.5 flex items-center gap-1 text-xs text-ink-500" aria-label="Breadcrumb">
            <span>Reports</span>
            <ChevronRight className="h-3 w-3" />
            <span className="text-ink-800">Weekly</span>
          </nav>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Weekly Team Report</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-ink-200 bg-white">
            <button className="flex h-9 w-9 items-center justify-center text-ink-500 hover:text-ink-900" onClick={() => setOffset((o) => o - 1)} title="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-44 px-2 text-center text-sm font-medium text-ink-800 tabular-nums">{label}</span>
            <button
              className="flex h-9 w-9 items-center justify-center text-ink-500 hover:text-ink-900 disabled:opacity-30"
              onClick={() => setOffset((o) => o + 1)}
              disabled={offset >= 0}
              title="Next week"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {offset !== 0 && (
            <Button variant="ghost" size="sm" onClick={() => setOffset(0)}>
              This week
            </Button>
          )}
          <Button variant="outline" onClick={exportCsv}>
            <Download />
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Kpi label="Approved estimate" value={fmtHours(totals.approvedEstimate)} sub={`${visible.length} team members`} dark />
        <Kpi
          label="Total time logged"
          value={fmtHours(logged)}
          sub={`${pct(logged, totals.approvedEstimate)} of approved estimate`}
          dot="bg-ink-900"
        />
        <Kpi label="Billable" value={fmtHours(totals.billable)} sub={pct(totals.billable, logged) + " of logged time"} dot={COLORS.billable} />
        <Kpi label="Non billable" value={fmtHours(totals.nonBillable)} sub={pct(totals.nonBillable, logged) + " of logged time"} dot={COLORS.non} />
        <Kpi label="Internal billable" value={fmtHours(totals.internalBillable)} sub={pct(totals.internalBillable, logged) + " of logged time"} dot={COLORS.internal} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-ink-900">Team members</h2>
            <p className="mt-0.5 text-xs text-ink-500">Hours logged against approved estimates for the selected week</p>
          </div>
          <div className="flex items-center gap-4">
            <Legend />
            <div className="relative">
              <Search className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter people…"
                className="h-8 w-44 rounded-lg border border-ink-200 bg-white pr-3 pl-8 text-xs placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/15"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] tracking-wide text-ink-500 uppercase">
                <Th label="Name" k="name" sort={sort} onSort={toggleSort} className="pl-5" />
                <Th label="Approved estimate" k="approvedEstimate" sort={sort} onSort={toggleSort} align="right" />
                <Th label="Total time logged" k="logged" sort={sort} onSort={toggleSort} align="right" />
                <Th label="Billable" k="billable" sort={sort} onSort={toggleSort} align="right" />
                <Th label="Non billable" k="nonBillable" sort={sort} onSort={toggleSort} align="right" />
                <Th label="Internal billable" k="internalBillable" sort={sort} onSort={toggleSort} align="right" />
                <th className="px-5 py-3 font-medium">Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {visible.map((r) => (
                <tr key={r.member.id} className="hover:bg-ink-50/60">
                  <td className="py-3 pr-3 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={r.member.name} size="sm" />
                      <div className="leading-tight">
                        <div className="font-medium text-ink-900">{r.member.name}</div>
                        <div className="text-[11px] text-ink-500">{r.member.role}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums text-ink-900">{formatShort(r.approvedEstimate)}</td>
                  <td className="bg-ink-50/50 px-3 py-3 text-right font-semibold tabular-nums text-ink-900">{formatShort(loggedOf(r))}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{formatShort(r.billable)}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", r.nonBillable > 0 ? "font-medium text-brand-700" : "text-ink-400")}>
                    {r.nonBillable > 0 ? formatShort(r.nonBillable) : "—"}
                  </td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", r.internalBillable > 0 ? "text-violet-700" : "text-ink-400")}>
                    {r.internalBillable > 0 ? formatShort(r.internalBillable) : "—"}
                  </td>
                  <td className="px-5 py-3">
                    <SplitBar row={r} />
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-ink-500">
                    No team members match “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink-200 bg-ink-50/60 font-semibold">
                <td className="py-3 pr-3 pl-5 text-ink-900">Team total</td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-900">{formatShort(totals.approvedEstimate)}</td>
                <td className="bg-ink-100/60 px-3 py-3 text-right tabular-nums text-ink-900">{formatShort(logged)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{formatShort(totals.billable)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-brand-700">{formatShort(totals.nonBillable)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-violet-700">{formatShort(totals.internalBillable)}</td>
                <td className="px-5 py-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <p className="mt-4 text-xs text-ink-500">
        Total time logged = Billable + Non billable + Internal billable · Billable = client time up to the approved estimate · Internal billable = internal project time up to the approved estimate · Non billable = time
        logged beyond the approved estimate.
      </p>
    </div>
  );
}

function pct(part: number, whole: number) {
  return whole ? `${Math.round((part / whole) * 100)}%` : "0%";
}

function Kpi({ label, value, sub, dot, dark }: { label: string; value: string; sub: string; dot?: string; dark?: boolean }) {
  return (
    <div className={cn("rounded-xl border p-4", dark ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200/80 bg-white")}>
      <div className={cn("flex items-center gap-1.5 text-xs font-medium", dark ? "text-ink-300" : "text-ink-600")}>
        {dot && <span className={cn("h-2 w-2 rounded-full", dot)} />}
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</div>
      <div className={cn("mt-1 text-[11px]", dark ? "text-ink-400" : "text-ink-500")}>{sub}</div>
    </div>
  );
}

function Legend() {
  return (
    <div className="hidden items-center gap-3 text-[11px] text-ink-600 md:flex">
      {[
        ["Billable", COLORS.billable],
        ["Internal", COLORS.internal],
        ["Non billable", COLORS.non],
      ].map(([l, c]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className={cn("h-2 w-2 rounded-full", c)} />
          {l}
        </span>
      ))}
    </div>
  );
}

function SplitBar({ row }: { row: WeeklyRow }) {
  const total = row.billable + row.internalBillable + row.nonBillable || 1;
  const seg = (v: number) => `${(v / total) * 100}%`;
  return (
    <div
      className="flex h-2 w-40 overflow-hidden rounded-full bg-ink-100"
      title={`Billable ${formatShort(row.billable)} · Internal ${formatShort(row.internalBillable)} · Non billable ${formatShort(row.nonBillable)}`}
    >
      <div className={COLORS.billable} style={{ width: seg(row.billable) }} />
      <div className={COLORS.internal} style={{ width: seg(row.internalBillable) }} />
      <div className={COLORS.non} style={{ width: seg(row.nonBillable) }} />
    </div>
  );
}

function Th({
  label,
  k,
  sort,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: "asc" | "desc" };
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={cn("px-3 py-3 font-medium", align === "right" && "text-right", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        onClick={() => onSort(k)}
        className={cn("inline-flex items-center gap-1 uppercase hover:text-ink-900", active && "text-ink-900")}
      >
        {label}
        <Icon className={cn("h-3 w-3", !active && "opacity-40")} />
      </button>
    </th>
  );
}
