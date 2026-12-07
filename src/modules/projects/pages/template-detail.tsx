import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, LayoutTemplate, ListChecks, Plus } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { formatShort } from "@/lib/utils";
import { api, type ProjectType, type Stage, type Template, type TemplateItem, type TemplateItemInput } from "../api";
import { byStage, hoursToMinutes, minutesToHours, TYPES } from "../lib";

type TemplateInput = Pick<Template, "brand_id" | "name" | "description" | "type" | "is_default" | "is_active">;

/** A project template: its details and its deliverables by stage (items open in a side panel). */
export default function TemplateDetail() {
  const { id = "" } = useParams();
  const { me } = useAuth();
  const isNew = id === "new";
  const q = useQuery(() => Promise.all([api.templates(), api.stages()]), [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const [templates, stages] = q.data;
  const template = templates.find((t) => t.id === id);
  if (!isNew && !template) return <ErrorNote error="This template does not exist." />;
  return (
    <TemplateRecord
      key={id}
      template={template ?? null}
      stages={stages.filter((s) => s.brand_id === (template?.brand_id ?? me!.brand_id))}
      brandId={me!.brand_id}
      reload={q.reload}
    />
  );
}

const toInput = (t: Template): TemplateInput => ({
  brand_id: t.brand_id,
  name: t.name,
  description: t.description,
  type: t.type,
  is_default: t.is_default,
  is_active: t.is_active,
});

function TemplateRecord({
  template,
  stages,
  brandId,
  reload,
}: {
  template: Template | null;
  stages: Stage[];
  brandId: string;
  reload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const edit = useEditable<TemplateInput>(template ? toInput(template) : undefined);
  const [created, setCreated] = useState<TemplateInput>({
    brand_id: brandId,
    name: "",
    description: "",
    type: "website_quick",
    is_default: false,
    is_active: true,
  });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const mode = !template ? "create" : edit.editing ? "edit" : "view";
  const value = template ? edit.draft : created;
  const items = template?.project_template_items ?? [];

  async function save() {
    const v = value!;
    if (!v.name.trim()) return toast.error("Give the template a name.");
    setBusy(true);
    try {
      const id = await api.saveTemplate(template?.id ?? null, v);
      toast.success(template ? "Template saved." : `Template "${v.name.trim()}" created. Add its deliverables.`);
      if (template) {
        edit.done();
        await reload();
      } else navigate(`../${id}`, { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: "Delete this template?",
      message: `"${template!.name}" and its ${items.length} deliverables will be deleted. Projects made from it keep theirs.`,
      confirmLabel: "Delete template",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.removeTemplate(template!.id);
      toast.success("Template deleted.");
      navigate("..", { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="max-w-4xl">
      <RecordHeader
        backTo=".."
        backLabel="Templates"
        title={template ? template.name : "New template"}
        badges={template?.is_default && mode === "view" ? <Badge tone="brand">Default</Badge> : undefined}
        mode={mode}
        busy={busy}
        canEdit
        canDelete
        onEdit={edit.start}
        onCancel={() => (template ? edit.cancel() : navigate("..", { relative: "path" }))}
        onSave={save}
        onDelete={remove}
        saveLabel={template ? undefined : "Create template"}
      />
      <Card className="mb-6">
        <CardHeader title="Template" icon={<LayoutTemplate className="size-4" />} />
        <div className="p-5">
          {mode === "view" ? (
            <ViewFields
              items={[
                { label: "For", value: template!.type ? TYPES[template!.type] : "Any type" },
                { label: "Active", value: template!.is_active ? "Yes" : "No" },
                { label: "Description", value: template!.description, wide: true },
              ]}
            />
          ) : (
            <TemplateFields value={value!} onChange={(v) => (template ? edit.setDraft(v) : setCreated(v))} />
          )}
        </div>
      </Card>
      {template && (
        <Card data-testid="template-items">
          <CardHeader
            title="Deliverables"
            description={`${items.length} · ${formatShort(items.reduce((a, i) => a + i.estimate_minutes, 0))} estimated`}
            icon={<ListChecks className="size-4" />}
            action={
              <Button size="sm" variant="outline" onClick={() => setOpen("new")}>
                <Plus />
                Add deliverable
              </Button>
            }
          />
          {items.length === 0 && <p className="px-5 py-8 text-center text-sm text-ink-500">No deliverables yet.</p>}
          {byStage(items, stages).map((g) => (
            <div key={g.stage?.id ?? "none"} className="border-b border-ink-100 last:border-0">
              <p className="bg-ink-50/60 px-5 py-1.5 text-xs font-semibold tracking-wide text-ink-600 uppercase">
                {g.stage?.name ?? "No stage"}
              </p>
              <ul className="divide-y divide-ink-100">
                {g.items.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => setOpen(i.id)}
                      className="flex w-full items-center gap-2 px-5 py-2.5 text-left text-sm hover:bg-ink-50"
                    >
                      <span className="min-w-0 flex-1 truncate text-ink-900">{i.name}</span>
                      {i.needs_approval && (
                        <Badge tone="amber">
                          <CheckCircle2 />
                          Approval
                        </Badge>
                      )}
                      {i.visibility === "team" && <Badge>Team only</Badge>}
                      <span className="w-16 text-right text-xs text-ink-500 tabular-nums">
                        {formatShort(i.estimate_minutes)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Card>
      )}
      {template && open && (
        <ItemSheet
          key={open}
          templateId={template.id}
          item={items.find((i) => i.id === open) ?? null}
          stages={stages}
          nextSort={(items.reduce((a, i) => Math.max(a, i.sort_order), 0) || 0) + 10}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

function TemplateFields({ value, onChange }: { value: TemplateInput; onChange: (v: TemplateInput) => void }) {
  const set = <K extends keyof TemplateInput>(k: K, v: TemplateInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Name" htmlFor="tp-name">
        <Input id="tp-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <FormField label="For projects of type" htmlFor="tp-type">
        <Combobox
          id="tp-type"
          placeholder="Any type"
          options={(Object.keys(TYPES) as ProjectType[]).map((t) => ({ value: t, label: TYPES[t] }))}
          value={value.type ?? ""}
          onChange={(v) =>
            onChange({ ...value, type: (v || null) as ProjectType | null, is_default: v ? value.is_default : false })
          }
        />
      </FormField>
      <FormField label="Description" htmlFor="tp-desc" className="sm:col-span-2">
        <Textarea
          id="tp-desc"
          rows={2}
          value={value.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
      <Switch
        checked={value.is_default}
        disabled={!value.type}
        onChange={(v) => set("is_default", v)}
        label="Default for this type"
        hint="Picked first on New project"
      />
      <Switch checked={value.is_active} onChange={(v) => set("is_active", v)} label="Active" />
    </div>
  );
}

function ItemSheet({
  templateId,
  item,
  stages,
  nextSort,
  onClose,
  onSaved,
}: {
  templateId: string;
  item: TemplateItem | null;
  stages: Stage[];
  nextSort: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [v, setV] = useState<TemplateItemInput>(() =>
    item
      ? {
          stage_id: item.stage_id,
          name: item.name,
          description: item.description,
          estimate_minutes: item.estimate_minutes,
          visibility: item.visibility,
          needs_approval: item.needs_approval,
          sort_order: item.sort_order,
        }
      : {
          stage_id: stages[0]?.id ?? null,
          name: "",
          description: "",
          estimate_minutes: 0,
          visibility: "client",
          needs_approval: false,
          sort_order: nextSort,
        },
  );
  const [hours, setHours] = useState(minutesToHours(v.estimate_minutes));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TemplateItemInput>(k: K, val: TemplateItemInput[K]) => setV({ ...v, [k]: val });

  async function run(work: () => Promise<void>, ok: string) {
    setBusy(true);
    try {
      await work();
      toast.success(ok);
      await onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  async function save() {
    if (!v.name.trim()) return toast.error("Give the deliverable a name.");
    const minutes = hours.trim() ? hoursToMinutes(hours) : 0;
    if (minutes == null) return toast.error("The estimate must be a number of hours, e.g. 1.5.");
    const row = { ...v, estimate_minutes: minutes, needs_approval: v.visibility === "client" && v.needs_approval };
    await run(() => api.saveTemplateItem(templateId, item?.id ?? null, row), item ? "Saved." : "Deliverable added.");
  }
  async function remove() {
    if (
      await confirm({
        title: "Remove this deliverable?",
        message: `"${item!.name}" will be removed from the template.`,
        confirmLabel: "Remove",
      })
    )
      await run(() => api.removeTemplateItem(item!.id), "Removed.");
  }

  return (
    <Sheet
      title={item ? "Template deliverable" : "New template deliverable"}
      onClose={onClose}
      footer={
        <>
          {item && (
            <Button variant="outline" className="mr-auto" onClick={remove} disabled={busy}>
              Remove
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {item ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <FormField label="Name" htmlFor="ti-name">
        <Input id="ti-name" value={v.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Stage" htmlFor="ti-stage">
          <Combobox
            id="ti-stage"
            options={stages
              .filter((s) => s.is_active || s.id === v.stage_id)
              .map((s) => ({ value: s.id, label: s.name }))}
            value={v.stage_id ?? ""}
            onChange={(x) => set("stage_id", x || null)}
          />
        </FormField>
        <FormField label="Estimate (hours)" htmlFor="ti-hours">
          <Input id="ti-hours" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
        </FormField>
        <FormField label="Order" htmlFor="ti-sort" hint="Lower comes first within a stage">
          <Input
            id="ti-sort"
            type="number"
            value={v.sort_order}
            onChange={(e) => set("sort_order", Math.floor(Number(e.target.value) || 0))}
          />
        </FormField>
      </div>
      <FormField label="Who sees it">
        <RadioGroup
          name="ti-visibility"
          value={v.visibility}
          onChange={(x) => set("visibility", x)}
          options={[
            { value: "client", label: "Client and team" },
            { value: "team", label: "Team only" },
          ]}
        />
      </FormField>
      <Switch
        checked={v.needs_approval}
        disabled={v.visibility === "team"}
        onChange={(x) => set("needs_approval", x)}
        label="Needs the client's approval"
      />
      <FormField label="Description" htmlFor="ti-desc">
        <Textarea
          id="ti-desc"
          rows={3}
          value={v.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
    </Sheet>
  );
}
