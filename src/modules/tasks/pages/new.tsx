import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { useToast } from "@/components/ui/toast";
import { api } from "../api";
import { todayIn } from "../lib";
import { DurationInput } from "./duration-input";
import { emptyTask, loadLookups, type Lookups, TaskFields, taskProblem } from "./task-form";

/** New task (a page: UI standard 4). ?client= or ?project= preselects the link. */
export default function NewTaskPage() {
  const q = useQuery(loadLookups, []);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <NewTaskForm lookups={q.data} />;
}

function NewTaskForm({ lookups }: { lookups: Lookups }) {
  const { me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const canBill = usePermission("tasks.set_billable");
  const [value, setValue] = useState(() => {
    const v = emptyTask(me!.id, todayIn(me!.timezone));
    const client = params.get("client");
    const project = params.get("project");
    if (client) v.organization_id = client;
    if (project) Object.assign(v, { kind: "internal", internal_project_id: project });
    return v;
  });
  const [billable, setBillable] = useState(0);
  const [busy, setBusy] = useState(false);

  async function save() {
    const problem = taskProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const { id } = await api.create({ ...value, name: value.name.trim() }, canBill ? billable : 0);
      toast.success(`Task "${value.name.trim()}" created.`);
      navigate(`/admin/tasks/${id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl">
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
      <Card className="p-5">
        <TaskFields value={value} onChange={setValue} lookups={lookups}>
          {canBill && (
            <FormField label="Billable hours" htmlFor="tk-billable" hint="Only managers set billable time.">
              <DurationInput id="tk-billable" label="Billable" value={billable} onChange={setBillable} />
            </FormField>
          )}
        </TaskFields>
      </Card>
    </div>
  );
}
