import { useState } from "react";
import { Plus } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { api, type ProjectStatus, type Stage } from "../api";
import { COLORS, toneOf } from "../lib";

const TABS = ["stages", "statuses"] as const;
type StageInput = Omit<Stage, "id">;
type StatusInput = Omit<ProjectStatus, "id">;

/** Stages (the timeline and deliverable groups) and project statuses, per company. */
export default function StagesStatusesPage() {
  const { me } = useAuth();
  const [tab, setTab] = useTabParam(TABS);
  const q = useQuery(() => Promise.all([api.stages(), api.statuses()]), []);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const brand = me!.brand_id;
  const stages = (q.data?.[0] ?? []).filter((s) => s.brand_id === brand);
  const statuses = (q.data?.[1] ?? []).filter((s) => s.brand_id === brand);

  const stageCols: Column<Stage>[] = [
    { key: "sort", header: "Order", sortValue: (s) => s.sort_order, render: (s) => s.sort_order },
    {
      key: "name",
      header: "Stage",
      sortValue: (s) => s.name,
      render: (s) => <Badge tone={toneOf(s.color)}>{s.name}</Badge>,
    },
    { key: "client", header: "Client sees it", render: (s) => (s.client_visible ? "Yes" : "No") },
    { key: "timeline", header: "On the timeline", render: (s) => (s.on_timeline ? "Yes" : "No") },
    { key: "active", header: "Active", render: (s) => (s.is_active ? "Yes" : "No") },
  ];
  const statusCols: Column<ProjectStatus>[] = [
    { key: "sort", header: "Order", sortValue: (s) => s.sort_order, render: (s) => s.sort_order },
    {
      key: "name",
      header: "Status",
      sortValue: (s) => s.name,
      render: (s) => (
        <span className="flex items-center gap-1.5">
          <Badge tone={toneOf(s.color)}>{s.name}</Badge>
          {s.is_default && <Badge tone="brand">Default</Badge>}
        </span>
      ),
    },
    { key: "closed", header: "Closes the project", render: (s) => (s.is_closed ? "Yes" : "No") },
    { key: "active", header: "Active", render: (s) => (s.is_active ? "Yes" : "No") },
  ];

  return (
    <div>
      <PageHeader
        title="Stages & statuses"
        description="Stages group deliverables and make the client's timeline; statuses track the project."
        primaryAction={
          <Button onClick={() => setOpen("new")}>
            <Plus />
            {tab === "stages" ? "New stage" : "New status"}
          </Button>
        }
      />
      <Tabs
        items={[
          { value: "stages", label: "Stages", count: stages.length },
          { value: "statuses", label: "Statuses", count: statuses.length },
        ]}
        value={tab}
        onChange={(t) => {
          setOpen(null);
          setTab(t);
        }}
      />
      {tab === "stages" ? (
        <DataTable
          rows={stages}
          columns={stageCols}
          rowKey={(s) => s.id}
          onRowClick={(s) => setOpen(s.id)}
          defaultSort={{ key: "sort", dir: "asc" }}
          loading={q.loading}
          error={q.error}
          emptyText="No stages yet."
        />
      ) : (
        <DataTable
          rows={statuses}
          columns={statusCols}
          rowKey={(s) => s.id}
          onRowClick={(s) => setOpen(s.id)}
          defaultSort={{ key: "sort", dir: "asc" }}
          loading={q.loading}
          error={q.error}
          emptyText="No statuses yet."
        />
      )}
      {open && tab === "stages" && (
        <StageSheet
          key={open}
          stage={stages.find((s) => s.id === open) ?? null}
          brand={brand}
          nextSort={Math.max(0, ...stages.map((s) => s.sort_order)) + 10}
          onClose={() => setOpen(null)}
          onSaved={q.reload}
        />
      )}
      {open && tab === "statuses" && (
        <StatusSheet
          key={open}
          status={statuses.find((s) => s.id === open) ?? null}
          brand={brand}
          nextSort={Math.max(0, ...statuses.map((s) => s.sort_order)) + 10}
          onClose={() => setOpen(null)}
          onSaved={q.reload}
        />
      )}
    </div>
  );
}

/** Save / delete wrapper shared by both sheets. */
function useSheetActions(onSaved: () => Promise<void>, onClose: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<void>, ok: string) {
    setBusy(true);
    try {
      await work();
      toast.success(ok);
      await onSaved();
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg.includes("foreign key") ? "It is in use. Switch it off (Active) instead of deleting it." : msg);
      setBusy(false);
    }
  }
  return { busy, run, toast };
}

function ColorField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <FormField label="Colour" htmlFor={id}>
      <Combobox
        id={id}
        clearable={false}
        options={COLORS.map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))}
        value={value}
        onChange={onChange}
        renderOption={(o) => <Badge tone={toneOf(o.value)}>{o.label}</Badge>}
      />
    </FormField>
  );
}

function StageSheet({
  stage,
  brand,
  nextSort,
  onClose,
  onSaved,
}: {
  stage: Stage | null;
  brand: string;
  nextSort: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const { busy, run, toast } = useSheetActions(onSaved, onClose);
  const [v, setV] = useState<StageInput>(() =>
    stage
      ? { ...stage }
      : {
          brand_id: brand,
          name: "",
          color: "slate",
          sort_order: nextSort,
          client_visible: true,
          on_timeline: true,
          is_active: true,
        },
  );
  const set = <K extends keyof StageInput>(k: K, x: StageInput[K]) => setV({ ...v, [k]: x });
  const { id: _id, ...rest } = v as Stage;
  return (
    <Sheet
      title={stage ? "Stage" : "New stage"}
      onClose={onClose}
      footer={
        <>
          {stage && (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={busy}
              onClick={async () =>
                (await confirm({
                  title: "Delete this stage?",
                  message: `"${stage.name}" will be deleted.`,
                  tone: "danger",
                })) && run(() => api.removeStage(stage.id), "Stage deleted.")
              }
            >
              Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              v.name.trim()
                ? run(() => api.saveStage(stage?.id ?? null, { ...rest, name: v.name.trim() }), "Stage saved.")
                : toast.error("Give the stage a name.")
            }
          >
            Save
          </Button>
        </>
      }
    >
      <FormField label="Name" htmlFor="st-name">
        <Input id="st-name" value={v.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField id="st-color" value={v.color} onChange={(c) => set("color", c)} />
        <FormField label="Order" htmlFor="st-sort">
          <Input
            id="st-sort"
            type="number"
            value={v.sort_order}
            onChange={(e) => set("sort_order", Math.floor(Number(e.target.value) || 0))}
          />
        </FormField>
      </div>
      <Switch
        checked={v.client_visible}
        onChange={(x) => set("client_visible", x)}
        label="The client sees this stage"
      />
      <Switch
        checked={v.on_timeline}
        onChange={(x) => set("on_timeline", x)}
        label="Show on the timeline"
        hint="Off for running stages like Communication"
      />
      <Switch checked={v.is_active} onChange={(x) => set("is_active", x)} label="Active" />
    </Sheet>
  );
}

function StatusSheet({
  status,
  brand,
  nextSort,
  onClose,
  onSaved,
}: {
  status: ProjectStatus | null;
  brand: string;
  nextSort: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const { busy, run, toast } = useSheetActions(onSaved, onClose);
  const [v, setV] = useState<StatusInput>(() =>
    status
      ? { ...status }
      : {
          brand_id: brand,
          name: "",
          color: "slate",
          sort_order: nextSort,
          is_closed: false,
          is_default: false,
          is_active: true,
        },
  );
  const set = <K extends keyof StatusInput>(k: K, x: StatusInput[K]) => setV({ ...v, [k]: x });
  const { id: _id, ...rest } = v as ProjectStatus;
  return (
    <Sheet
      title={status ? "Status" : "New status"}
      onClose={onClose}
      footer={
        <>
          {status && !status.is_default && (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={busy}
              onClick={async () =>
                (await confirm({
                  title: "Delete this status?",
                  message: `"${status.name}" will be deleted.`,
                  tone: "danger",
                })) && run(() => api.removeStatus(status.id), "Status deleted.")
              }
            >
              Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              v.name.trim()
                ? run(() => api.saveStatus(status?.id ?? null, { ...rest, name: v.name.trim() }), "Status saved.")
                : toast.error("Give the status a name.")
            }
          >
            Save
          </Button>
        </>
      }
    >
      <FormField label="Name" htmlFor="ss-name">
        <Input id="ss-name" value={v.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField id="ss-color" value={v.color} onChange={(c) => set("color", c)} />
        <FormField label="Order" htmlFor="ss-sort">
          <Input
            id="ss-sort"
            type="number"
            value={v.sort_order}
            onChange={(e) => set("sort_order", Math.floor(Number(e.target.value) || 0))}
          />
        </FormField>
      </div>
      <Switch
        checked={v.is_closed}
        onChange={(x) => set("is_closed", x)}
        label="Closes the project"
        hint="Closed projects leave the hours report and the task pickers"
      />
      <Switch
        checked={v.is_default}
        disabled={status?.is_default}
        onChange={(x) => set("is_default", x)}
        label="Default for new projects"
        hint={status?.is_default ? "Make another status the default to change this" : undefined}
      />
      <Switch checked={v.is_active} onChange={(x) => set("is_active", x)} label="Active" />
    </Sheet>
  );
}
