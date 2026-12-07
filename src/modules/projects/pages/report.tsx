import { Link } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { cn, formatShort } from "@/lib/utils";
import { api, type Project, type ProjectType, type Summary } from "../api";
import { emptySummary, hoursState, progress, TYPES } from "../lib";
import { ProgressBar } from "./list";
import { personName } from "./project-form";

interface Row extends Project {
  client: string;
  stage: string;
  sum: Summary;
  owners: string[];
  limit: number;
  percent: number;
  state: "none" | "ok" | "near" | "over";
}

const STATE = {
  none: { label: "No estimate", tone: "neutral" },
  ok: { label: "On track", tone: "green" },
  near: { label: "Near limit", tone: "amber" },
  over: { label: "Over", tone: "violet" },
} as const;

/** Report: open projects, logged hours against the estimate (approved high figure, else the deliverables'). */
export default function HoursReport() {
  const q = useQuery(
    () =>
      Promise.all([api.projects(), api.summaries(), api.statuses(), api.stages(), api.organizations(), api.people()]),
    [],
  );
  const [projects, summaries, statuses, stages, orgs, people] = q.data ?? [[], [], [], [], [], []];
  const rows: Row[] = projects
    .filter((p) => !statuses.find((s) => s.id === p.status_id)?.is_closed)
    .map((p) => {
      const sum = summaries.find((s) => s.project_id === p.id) ?? emptySummary(p.id);
      const h = hoursState(sum.logged_minutes, sum.estimate_minutes, p.estimate_high_minutes);
      return {
        ...p,
        client: p.type === "internal" ? "Internal" : (orgs.find((o) => o.id === p.organization_id)?.name ?? "—"),
        stage: stages.find((s) => s.id === sum.stage_id)?.name ?? "",
        sum,
        owners: p.project_members.filter((m) => m.is_owner && m.profile_id).map((m) => m.profile_id!),
        ...h,
      };
    });

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Project",
      sortValue: (r) => r.name,
      render: (r) => (
        <>
          <Link to={`../${r.id}`} relative="path" className="font-medium text-ink-900 hover:underline">
            {r.name}
          </Link>
          <span className="block text-xs text-ink-500">
            {r.code} · {r.client}
          </span>
        </>
      ),
    },
    {
      key: "owners",
      header: "Owners",
      sortValue: (r) => personName(people, r.owners[0]),
      render: (r) => r.owners.map((o) => personName(people, o)).join(", ") || "—",
    },
    { key: "stage", header: "Stage", sortValue: (r) => r.stage, render: (r) => r.stage || "—" },
    {
      key: "progress",
      header: "Progress",
      sortValue: (r) => progress(r.sum.deliverables_done, r.sum.deliverables_total),
      render: (r) => <ProgressBar done={r.sum.deliverables_done} total={r.sum.deliverables_total} />,
    },
    {
      key: "estimate",
      header: "Estimate",
      align: "right",
      sortValue: (r) => r.limit,
      render: (r) => (
        <span className="text-sm tabular-nums" title="Approved high figure when set, else the deliverables">
          {r.limit ? formatShort(r.limit) : "—"}
          {r.estimate_high_minutes != null && <span className="block text-xs text-ink-400">agreed</span>}
        </span>
      ),
    },
    {
      key: "logged",
      header: "Logged",
      align: "right",
      sortValue: (r) => r.sum.logged_minutes,
      render: (r) => <span className="text-sm tabular-nums">{formatShort(r.sum.logged_minutes)}</span>,
    },
    {
      key: "left",
      header: "Left",
      align: "right",
      sortValue: (r) => (r.limit ? r.limit - r.sum.logged_minutes : null),
      render: (r) =>
        r.limit ? (
          <span className={cn("text-sm tabular-nums", r.state === "over" && "font-semibold text-red-600")}>
            {r.state === "over"
              ? `−${formatShort(r.sum.logged_minutes - r.limit)}`
              : formatShort(r.limit - r.sum.logged_minutes)}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "used",
      header: "Used",
      sortValue: (r) => (r.limit ? r.percent : null),
      render: (r) => (
        <span className="flex items-center gap-2">
          {r.limit > 0 && <span className="w-10 text-right text-xs tabular-nums text-ink-600">{r.percent}%</span>}
          <Badge tone={STATE[r.state].tone}>{STATE[r.state].label}</Badge>
        </span>
      ),
    },
  ];

  const filters: FilterDef<Row>[] = [
    {
      key: "state",
      label: "Hours",
      options: (Object.keys(STATE) as Row["state"][]).map((s) => ({ value: s, label: STATE[s].label })),
      match: (r, v) => r.state === v,
    },
    {
      key: "type",
      label: "Type",
      options: (Object.keys(TYPES) as ProjectType[]).map((t) => ({ value: t, label: TYPES[t] })),
      match: (r, v) => r.type === v,
    },
    {
      key: "owner",
      label: "Owner",
      options: people.map((p) => ({ value: p.id, label: p.name })),
      match: (r, v) => r.owners.includes(v),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Active projects: hours vs estimate"
        description="Open projects. Logged = time on the project's tasks (Tasks & Time). Estimate = the agreed high figure, else the deliverables."
      />
      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        rowHref={(r) => `../${r.id}`}
        searchText={(r) => `${r.code} ${r.name} ${r.client}`}
        searchPlaceholder="Search code, name or client"
        defaultSort={{ key: "used", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No open projects."
        footer={totals}
      />
    </div>
  );
}

const totals = (rows: Row[]) => <Totals rows={rows} />;

function Totals({ rows }: { rows: Row[] }) {
  const logged = rows.reduce((a, r) => a + r.sum.logged_minutes, 0);
  const limit = rows.reduce((a, r) => a + r.limit, 0);
  return (
    <span data-testid="report-total">
      {rows.length} project{rows.length === 1 ? "" : "s"} · {formatShort(logged)} logged of {formatShort(limit)}{" "}
      estimated · {rows.filter((r) => r.state === "over").length} over
    </span>
  );
}
