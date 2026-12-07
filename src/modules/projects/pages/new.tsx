import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, FolderKanban, LayoutTemplate } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, NoAccess, PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { useToast } from "@/components/ui/toast";
import { formatShort } from "@/lib/utils";
import { api, type ProjectInput, type ProjectType, type Template } from "../api";
import { byStage } from "../lib";
import { emptyProject, loadLookups, type Lookups, ProjectFields, projectProblem, TypeField } from "./project-form";

/** New project (a page: UI standard 4). Left: type and template with its deliverables. Right: the details. */
export default function NewProjectPage() {
  const allowed = usePermission("projects.create");
  const q = useQuery(loadLookups, []);
  if (!allowed) return <NoAccess />;
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <NewProjectForm lookups={q.data} />;
}

const templatesFor = (templates: readonly Template[], brand: string, type: ProjectType) =>
  templates.filter((t) => t.is_active && t.brand_id === brand && (t.type === type || t.type === null));
const defaultTemplate = (templates: readonly Template[], brand: string, type: ProjectType) =>
  templatesFor(templates, brand, type).find((t) => t.is_default && t.type === type)?.id ?? "";

function NewProjectForm({ lookups }: { lookups: Lookups }) {
  const { me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const brand = me!.brand_id;
  const [value, setValue] = useState<ProjectInput>(() => emptyProject(me!.id));
  const [templateId, setTemplateId] = useState(() => defaultTemplate(lookups.templates, brand, value.type));
  const [busy, setBusy] = useState(false);
  const choices = templatesFor(lookups.templates, brand, value.type);
  const template = lookups.templates.find((t) => t.id === templateId);
  const items = template?.project_template_items ?? [];
  const stages = lookups.stages.filter((s) => s.brand_id === brand);

  function change(v: ProjectInput) {
    if (v.type !== value.type) setTemplateId(defaultTemplate(lookups.templates, brand, v.type));
    setValue(v);
  }

  async function save() {
    const problem = projectProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const { id } = await api.create(value, templateId || null);
      toast.success(
        `Project "${value.name.trim()}" created${items.length ? ` with ${items.length} deliverables` : ""}.`,
      );
      navigate(`../${id}`, { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo=".."
        backLabel="Projects"
        title="New project"
        mode="create"
        busy={busy}
        onCancel={() => navigate("..", { relative: "path" })}
        onSave={save}
        saveLabel="Create project"
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <CardHeader title="Type and template" icon={<LayoutTemplate className="size-4" />} />
          <div className="space-y-4 p-5">
            <TypeField value={value} onChange={change} />
            <FormField label="Template" htmlFor="pr-template" hint="Its deliverables are added to the project">
              <Combobox
                id="pr-template"
                options={choices.map((t) => ({ value: t.id, label: t.name, hint: t.description ?? undefined }))}
                value={templateId}
                onChange={setTemplateId}
                placeholder="No template (start empty)"
              />
            </FormField>
            {items.length > 0 && (
              <div data-testid="template-preview" className="space-y-3 rounded-lg bg-ink-50 p-3">
                <p className="text-xs text-ink-500">
                  {items.length} deliverables · {formatShort(items.reduce((a, i) => a + i.estimate_minutes, 0))}{" "}
                  estimated
                </p>
                {byStage(items, stages).map((g) => (
                  <div key={g.stage?.id ?? "none"}>
                    <p className="mb-1 text-xs font-medium text-ink-700">{g.stage?.name ?? "No stage"}</p>
                    <ul className="space-y-1">
                      {g.items.map((i) => (
                        <li key={i.id} className="flex items-center gap-2 text-sm text-ink-800">
                          <span className="min-w-0 flex-1 truncate">{i.name}</span>
                          {i.needs_approval && (
                            <Badge tone="amber">
                              <CheckCircle2 />
                              Approval
                            </Badge>
                          )}
                          {i.visibility === "team" && <Badge>Team only</Badge>}
                          <span className="text-xs text-ink-500 tabular-nums">{formatShort(i.estimate_minutes)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Project details" icon={<FolderKanban className="size-4" />} />
          <div className="p-5">
            <ProjectFields value={value} onChange={change} lookups={lookups} />
          </div>
        </Card>
      </div>
    </div>
  );
}
