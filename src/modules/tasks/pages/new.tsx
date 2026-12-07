import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Briefcase, CalendarClock, CalendarDays, ClipboardList, Plus, X } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { scopeOf } from "@/platform/permissions/can";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useToast } from "@/components/ui/toast";
import { formatShort } from "@/lib/utils";
import { api } from "../api";
import { addDays, todayIn } from "../lib";
import { DurationInput } from "./duration-input";
import {
  emptyTask,
  loadLookups,
  type Lookups,
  TaskDetailsFields,
  taskProblem,
  TaskTimeFields,
  TaskWorkFields,
} from "./task-form";

/** New task (a page: UI standard 4). Same two cards as the task page: details left, time right. */
export default function NewTaskPage() {
  const { me } = useAuth();
  const q = useQuery(loadLookups, [], { key: `tasks:lookups:${me!.id}` });
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <NewTaskForm lookups={q.data} />;
}

interface PlanRow {
  key: number;
  date: string;
  minutes: number;
}

function NewTaskForm({ lookups }: { lookups: Lookups }) {
  const { me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const canBill = usePermission("tasks.set_billable");
  const today = todayIn(me!.timezone);
  const [value, setValue] = useState(() => {
    const v = emptyTask(me!.id, params.get("date") ?? today);
    const client = params.get("client");
    const project = params.get("project");
    if (client) v.organization_id = client;
    if (project) Object.assign(v, { kind: "internal", internal_project_id: project });
    // From a deliverable in the Projects app: link the task to it (and its project).
    const deliverable = lookups.deliverables.find((d) => d.id === params.get("deliverable"));
    if (deliverable) {
      v.project_id = deliverable.project_id;
      v.deliverable_id = deliverable.id;
      // Task type "Project" is the one that shows the project and deliverable pickers.
      v.category_id = lookups.categories.find((c) => c.links_to === "projects")?.id ?? null;
      if (!client) v.kind = "internal";
      v.name = deliverable.name;
    }
    return v;
  });
  const [billable, setBillable] = useState(0);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [busy, setBusy] = useState(false);

  // Day plans belong to the owner. You may plan your own days, and a manager their team's (RLS checks the same).
  const editScope = scopeOf(me, "tasks.edit");
  const owner = lookups.people.find((p) => p.id === value.owner_id);
  const canPlan = value.owner_id === me!.id || editScope === "all" || (editScope === "team" && !!owner?.in_my_team);
  const planned = plans.reduce((a, p) => a + p.minutes, 0);

  function addPlan() {
    const last = plans.at(-1)?.date;
    setPlans([
      ...plans,
      { key: Date.now(), date: last ? addDays(last, 1) : (value.scheduled_on ?? today), minutes: 60 },
    ]);
  }

  async function save() {
    const problem = taskProblem(value);
    if (problem) return toast.error(problem);
    if (plans.some((p) => !p.date || p.minutes <= 0)) return toast.error("Each planned day needs a date and hours.");
    setBusy(true);
    try {
      const { id } = await api.create({ ...value, name: value.name.trim() }, canBill ? billable : 0);
      if (canPlan) for (const p of plans) await api.planDay(id, value.owner_id, p.date, p.minutes);
      toast.success(`Task "${value.name.trim()}" created.`);
      navigate(`/admin/tasks/${id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo="/admin/tasks"
        backLabel="Tasks"
        title="New task"
        mode="create"
        saveLabel="Create task"
        busy={busy}
        onCancel={() => navigate(-1)}
        onSave={() => void save()}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Left: time (as in the approved prototype). Right: the task itself. */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Time & schedule" icon={<CalendarClock className="size-4" />} />
            <div className="p-5">
              <TaskTimeFields value={value} onChange={setValue}>
                {canBill ? (
                  <FormField label="Billable hours" htmlFor="tk-billable" hint="Only managers set billable time.">
                    <DurationInput id="tk-billable" label="Billable" value={billable} onChange={setBillable} />
                  </FormField>
                ) : (
                  <p className="text-xs text-ink-500 sm:col-span-2">A manager sets the billable hours.</p>
                )}
              </TaskTimeFields>
            </div>
          </Card>

          {canPlan && (
            <Card data-testid="plan-days">
              <CardHeader
                title="Plan days"
                icon={<CalendarDays className="size-4" />}
                description={`Hours ${value.owner_id === me!.id ? "you" : (owner?.name ?? "the primary person")} will spend on which day (optional).`}
                action={
                  <Button size="sm" variant="outline" onClick={addPlan}>
                    <Plus /> Add day
                  </Button>
                }
              />
              <ul className="divide-y divide-ink-100">
                {plans.map((p, i) => (
                  <li key={p.key} className="flex flex-wrap items-center gap-2 px-5 py-3">
                    <Input
                      type="date"
                      aria-label={`Plan date ${i + 1}`}
                      className="w-44 flex-1"
                      value={p.date}
                      onChange={(e) =>
                        setPlans(plans.map((x) => (x.key === p.key ? { ...x, date: e.target.value } : x)))
                      }
                    />
                    <DurationInput
                      label={`Plan ${i + 1}`}
                      value={p.minutes}
                      onChange={(m) => setPlans(plans.map((x) => (x.key === p.key ? { ...x, minutes: m } : x)))}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove planned day ${i + 1}`}
                      onClick={() => setPlans(plans.filter((x) => x.key !== p.key))}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
                {plans.length === 0 && (
                  <li className="px-5 py-6 text-center text-sm text-ink-500">
                    No days planned yet. You can also plan later on the task or on the Plan board.
                  </li>
                )}
              </ul>
              {plans.length > 0 && (
                <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
                  {plans.length} day{plans.length === 1 ? "" : "s"} · {formatShort(planned)} planned
                  {canBill && billable > 0 && planned > billable && " · more than the billable hours"}
                </p>
              )}
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Task details" icon={<ClipboardList className="size-4" />} />
            <div className="p-5">
              <TaskDetailsFields value={value} onChange={setValue} lookups={lookups} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Work for" icon={<Briefcase className="size-4" />} />
            <div className="p-5">
              <TaskWorkFields value={value} onChange={setValue} lookups={lookups} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
