import { PersonAvatar } from "@/platform/auth/avatars";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { Can, usePermission } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Board, Draggable, DropColumn, MoveMenu } from "@/components/ui/board";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn, daysUntil, formatDate, formatShort } from "@/lib/utils";
import { api, type Project, type ProjectStatus, type ProjectType, type Summary } from "../api";
import { emptySummary, hoursState, progress, toneOf, TYPES } from "../lib";
import { personName } from "./project-form";

const VIEWS = ["list", "board"] as const;

interface Row extends Project {
  client: string;
  status: ProjectStatus | undefined;
  stage: string;
  sum: Summary;
  owners: string[];
}

export default function ProjectsPage() {
  const { me } = useAuth();
  const toast = useToast();
  const [view, setView] = useTabParam(VIEWS, "view");
  const canEdit = usePermission("projects.edit");
  const q = useQuery(
    () =>
      Promise.all([api.projects(), api.summaries(), api.statuses(), api.stages(), api.organizations(), api.people()]),
    [],
  );
  const [projects, summaries, statuses, stages, orgs, people] = q.data ?? [[], [], [], [], [], []];

  const rows: Row[] = projects.map((p) => ({
    ...p,
    client: p.type === "internal" ? "Internal" : (orgs.find((o) => o.id === p.organization_id)?.name ?? "—"),
    status: statuses.find((s) => s.id === p.status_id),
    stage: "",
    sum: summaries.find((s) => s.project_id === p.id) ?? emptySummary(p.id),
    owners: p.project_members.filter((m) => m.is_owner && m.profile_id).map((m) => m.profile_id!),
  }));
  for (const r of rows) {
    const total = r.sum.deliverables_total;
    r.stage =
      total > 0 && r.sum.deliverables_done === total
        ? "Complete"
        : (stages.find((s) => s.id === r.sum.stage_id)?.name ?? "");
  }
  const columnsByName = statuses
    .filter((s) => s.brand_id === me!.brand_id && s.is_active)
    .toSorted((a, b) => a.sort_order - b.sort_order);

  async function move(projectId: string, statusName: string) {
    const p = rows.find((r) => r.id === projectId);
    const target = statuses.find((s) => s.name === statusName && s.brand_id === p?.brand_id);
    if (!p || !target) return toast.error("That status does not exist for this project's company.");
    try {
      await api.setStatus(p.id, target.id);
      toast.success(`${p.code} moved to ${target.name}.`);
      await q.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Project",
      sortValue: (r) => r.name,
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {r.name}
          </Link>
          <span className="block text-xs text-ink-500">
            {r.code} · {TYPES[r.type]}
          </span>
        </>
      ),
    },
    { key: "client", header: "Client", sortValue: (r) => r.client, render: (r) => r.client },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status?.sort_order,
      render: (r) => (r.status ? <Badge tone={toneOf(r.status.color)}>{r.status.name}</Badge> : "—"),
    },
    { key: "stage", header: "Stage", sortValue: (r) => r.stage, render: (r) => r.stage || "—" },
    {
      key: "progress",
      header: "Progress",
      sortValue: (r) => progress(r.sum.deliverables_done, r.sum.deliverables_total),
      render: (r) => <ProgressBar done={r.sum.deliverables_done} total={r.sum.deliverables_total} />,
    },
    {
      key: "hours",
      header: "Hours",
      align: "right",
      sortValue: (r) => r.sum.logged_minutes,
      render: (r) => <Hours sum={r.sum} high={r.estimate_high_minutes} />,
    },
    {
      key: "owners",
      header: "Owners",
      render: (r) => (
        <span className="flex -space-x-1.5" title={r.owners.map((o) => personName(people, o)).join(", ")}>
          {r.owners.slice(0, 3).map((o) => (
            <PersonAvatar key={o} id={o} name={personName(people, o)} size="sm" className="ring-2 ring-white" />
          ))}
        </span>
      ),
    },
    {
      key: "target",
      header: "Target",
      sortValue: (r) => r.target_on,
      render: (r) => (r.target_on ? <DueDate date={r.target_on} closed={!!r.status?.is_closed} /> : "—"),
    },
  ];

  const filters: FilterDef<Row>[] = [
    { key: "mine", label: "Mine", match: (r) => r.project_members.some((m) => m.profile_id === me!.id) },
    {
      key: "type",
      label: "Type",
      options: (Object.keys(TYPES) as ProjectType[]).map((t) => ({ value: t, label: TYPES[t] })),
      match: (r, v) => r.type === v,
    },
    {
      key: "status",
      label: "Status",
      options: [
        { value: "open", label: "Open (not closed)" },
        ...columnsByName.map((s) => ({ value: s.name, label: s.name })),
      ],
      match: (r, v) => (v === "open" ? !r.status?.is_closed : r.status?.name === v),
    },
    {
      key: "owner",
      label: "Owner",
      options: people.map((p) => ({ value: p.id, label: p.name })),
      match: (r, v) => r.owners.includes(v),
    },
    {
      key: "due",
      label: "Target",
      options: [
        { value: "overdue", label: "Overdue" },
        { value: "week", label: "In the next 7 days" },
        { value: "month", label: "In the next 30 days" },
      ],
      match: (r, v) => {
        if (!r.target_on || r.status?.is_closed) return false;
        const d = daysUntil(r.target_on);
        return v === "overdue" ? d < 0 : d >= 0 && d <= (v === "week" ? 7 : 30);
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Projects"
        description={`${projects.length} project${projects.length === 1 ? "" : "s"}`}
        primaryAction={
          <Can perm="projects.create">
            <LinkButton to="new">
              <Plus />
              New project
            </LinkButton>
          </Can>
        }
      />
      <Tabs
        items={[
          { value: "list", label: "List" },
          { value: "board", label: "Board" },
        ]}
        value={view}
        onChange={setView}
      />
      {view === "list" ? (
        <DataTable
          rows={rows}
          columns={columns}
          filters={filters}
          rowKey={(r) => r.id}
          rowHref={(r) => r.id}
          searchText={(r) => `${r.code} ${r.name} ${r.client} ${r.stage}`}
          searchPlaceholder="Search code, name, client or stage"
          defaultSort={{ key: "target", dir: "asc" }}
          loading={q.loading}
          error={q.error}
          emptyText="No projects yet."
        />
      ) : (
        <Board onDrop={move}>
          <div className="flex gap-3 overflow-x-auto pb-4" data-testid="project-board">
            {columnsByName.map((s) => {
              const cards = rows.filter((r) => r.status?.name === s.name);
              return (
                <DropColumn
                  key={s.id}
                  id={s.name}
                  disabled={!canEdit}
                  className="w-72 shrink-0 rounded-xl bg-ink-50 p-2"
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <Badge tone={toneOf(s.color)}>{s.name}</Badge>
                    <span className="text-xs text-ink-500">{cards.length}</span>
                  </div>
                  <div className="min-h-24 space-y-2">
                    {cards.map((r) => (
                      <Draggable key={r.id} id={r.id} from={s.name} disabled={!canEdit}>
                        <div className="rounded-lg border border-ink-200 bg-white p-3 shadow-sm" data-card={r.code}>
                          <div className="flex items-start gap-2">
                            <Link to={r.id} className="min-w-0 flex-1 text-sm font-medium text-ink-900 hover:underline">
                              {r.name}
                            </Link>
                            {canEdit && (
                              <MoveMenu
                                label={`Move ${r.code}`}
                                targets={columnsByName
                                  .filter((t) => t.name !== s.name)
                                  .map((t) => ({ id: t.name, label: `Move to ${t.name}` }))}
                                onMove={(t) => void move(r.id, t)}
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-ink-500">
                            {r.code} · {r.client}
                          </p>
                          <div className="mt-2">
                            <ProgressBar done={r.sum.deliverables_done} total={r.sum.deliverables_total} />
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs text-ink-500">
                            <span>{r.stage || "No deliverables"}</span>
                            <Hours sum={r.sum} high={r.estimate_high_minutes} />
                          </div>
                        </div>
                      </Draggable>
                    ))}
                  </div>
                </DropColumn>
              );
            })}
          </div>
        </Board>
      )}
    </div>
  );
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = progress(done, total);
  return (
    <span className="flex items-center gap-2" title={`${done} of ${total} deliverables completed`}>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-ink-100">
        <span className="block h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs text-ink-500 tabular-nums">{pct}%</span>
    </span>
  );
}

export function Hours({ sum, high }: { sum: Summary; high: number | null }) {
  const h = hoursState(sum.logged_minutes, sum.estimate_minutes, high);
  return (
    <span
      className={cn(
        "text-xs tabular-nums",
        h.state === "over" ? "font-semibold text-red-600" : h.state === "near" ? "text-amber-700" : "text-ink-700",
      )}
      title={h.limit ? `${h.percent}% of the estimate` : "No estimate"}
    >
      {formatShort(sum.logged_minutes)}
      {h.limit > 0 && <span className="text-ink-400"> / {formatShort(h.limit)}</span>}
    </span>
  );
}

function DueDate({ date, closed }: { date: string; closed: boolean }) {
  const late = !closed && daysUntil(date) < 0;
  return (
    <span className={cn("text-sm", late && "font-medium text-red-600")}>
      {formatDate(date)}
      {late && " · late"}
    </span>
  );
}
