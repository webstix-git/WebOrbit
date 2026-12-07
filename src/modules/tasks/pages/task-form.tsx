import { useState } from "react";
import { Briefcase, Building2, Pencil, Star } from "lucide-react";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import {
  api,
  type DeliverableOption,
  type ListItem,
  type Option,
  type Person,
  type ProjectOption,
  type TaskInput,
  type TaskTypeItem,
} from "../api";
import { cn } from "@/lib/utils";
import { RECURRENCE, STATUS, typeLinks, withPrimary } from "../lib";

/** Everything the task screens look names up in. */
export interface Lookups {
  people: Person[];
  organizations: Option[];
  domains: Option[];
  services: Option[];
  /** Old activity list (General, Bug fix…): no longer on the form, kept for existing tasks and the list filter. */
  types: ListItem[];
  /** Task types (stored as task_categories): Project, Ticket, SEO, Maintenance… with the module each links to. */
  categories: TaskTypeItem[];
  projects: ListItem[];
  /** Projects app: open projects and their deliverables (empty when that app is off). */
  clientProjects: ProjectOption[];
  deliverables: DeliverableOption[];
}

export async function loadLookups(): Promise<Lookups> {
  const [people, organizations, domains, services, types, categories, projects, clientProjects, deliverables] =
    await Promise.all([
      api.people(),
      api.organizations(),
      api.domains(),
      api.clientServices(),
      api.list("task_types"),
      api.taskTypes(),
      api.list("internal_projects"),
      api.projectOptions(),
      api.deliverableOptions(),
    ]);
  return { people, organizations, domains, services, types, categories, projects, clientProjects, deliverables };
}

/** id -> name maps for lists and labels. */
const toMap = (rows: { id: string; name: string }[]) => new Map(rows.map((r) => [r.id, r.name]));

export function nameMaps(l: Lookups) {
  const m = toMap;
  return {
    person: m(l.people),
    org: m(l.organizations),
    domain: m(l.domains),
    service: m(l.services),
    type: m(l.types),
    category: m(l.categories),
    project: m(l.projects),
    clientProject: m(l.clientProjects),
    deliverable: m(l.deliverables),
  };
}

/** A new task: a client task assigned to me (primary). `typeId` presets the task type. */
export const emptyTask = (me: string, today: string, typeId: string | null = null): TaskInput => ({
  name: "",
  description: "",
  type_id: null,
  category_id: typeId,
  kind: "client",
  organization_id: null,
  domain_id: null,
  client_service_id: null,
  internal_project_id: null,
  project_id: null,
  deliverable_id: null,
  owner_id: me,
  status: "not_started",
  is_priority: false,
  scheduled_on: today,
  due_on: null,
  recurrence: "none",
  recurrence_every: 1,
  recurrence_until: null,
  assignees: [me],
});

export function taskProblem(v: TaskInput): string | null {
  if (!v.name.trim()) return "Give the task a name.";
  if (!v.assignees.length || !v.owner_id) return "Choose at least one person.";
  if (v.kind === "client" && !v.organization_id) return "Choose a client.";
  if (v.kind === "internal" && !v.internal_project_id) return "Choose an internal project.";
  if (v.due_on && v.scheduled_on && v.due_on < v.scheduled_on) return "The due date is before the scheduled date.";
  if (v.recurrence !== "none" && (!Number.isInteger(v.recurrence_every) || v.recurrence_every < 1))
    return "Repeat every must be 1 or more.";
  return null;
}

const opts = (rows: { id: string; name: string; is_active?: boolean }[], keep?: string | null): ComboOption[] =>
  rows.filter((r) => r.is_active !== false || r.id === keep).map((r) => ({ value: r.id, label: r.name }));

type FieldProps = { value: TaskInput; onChange: (v: TaskInput) => void };

/** Card "Task details": name, description, people (with the primary one), status, priority. Same on New and Edit. */
export function TaskDetailsFields({ value, onChange, lookups }: FieldProps & { lookups: Lookups }) {
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => onChange({ ...value, [k]: v });
  const people = lookups.people.map((p) => ({ value: p.id, label: p.name }));
  const name = (id: string) => lookups.people.find((p) => p.id === id)?.name ?? "Former staff";
  const [openDesc, setOpenDesc] = useState(() => !!value.description?.trim());

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Task name" htmlFor="tk-name" className="sm:col-span-2">
        <Input id="tk-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <div className="sm:col-span-2" data-testid="tk-desc-field">
        {openDesc ? (
          <FormField label="Task description" htmlFor="tk-desc">
            <Textarea
              id="tk-desc"
              rows={4}
              autoFocus={!value.description}
              value={value.description ?? ""}
              onChange={(e) => set("description", e.target.value)}
            />
          </FormField>
        ) : (
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-700">Task description</p>
            <button
              type="button"
              aria-label="Edit description"
              onClick={() => setOpenDesc(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-ink-200 px-3 py-2 text-left text-sm text-ink-400 hover:border-ink-300 hover:text-ink-600"
            >
              <Pencil className="size-3.5" />
              Add a description (optional)
            </button>
          </div>
        )}
      </div>
      <FormField
        label="Assigned to"
        htmlFor="tk-assignees"
        className="sm:col-span-2"
        hint={
          value.assignees.length > 1
            ? "Primary is responsible for the task. Click a name to make it primary."
            : "Everyone who works on it."
        }
      >
        <Combobox
          id="tk-assignees"
          multiple
          placeholder="Choose people"
          options={people}
          value={value.assignees}
          onChange={(v) => onChange({ ...value, ...withPrimary(v, value.owner_id) })}
        />
        {value.assignees.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1" data-testid="tk-primary">
            <span className="text-xs text-ink-500">Primary:</span>
            {value.assignees.map((id) => {
              const primary = id === value.owner_id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={primary}
                  onClick={() => set("owner_id", id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ring-inset [&_svg]:size-3",
                    primary
                      ? "bg-amber-50 font-medium text-amber-800 ring-amber-200"
                      : "bg-white text-ink-600 ring-ink-200 hover:bg-ink-50",
                  )}
                >
                  <Star className={cn(primary && "fill-current")} />
                  {name(id)}
                </button>
              );
            })}
          </div>
        )}
      </FormField>
      <FormField label="Status" htmlFor="tk-status">
        <Combobox
          id="tk-status"
          clearable={false}
          options={Object.entries(STATUS).map(([k, st]) => ({ value: k, label: st.label }))}
          value={value.status}
          onChange={(v) => v && set("status", v as TaskInput["status"])}
        />
      </FormField>
      <FormField label="Priority">
        <Switch
          className="min-h-9"
          checked={value.is_priority}
          onChange={(on) => set("is_priority", on)}
          label="Priority task"
        />
      </FormField>
    </div>
  );
}

/**
 * Card "Work for": Client or Internal first. Internal: the internal project, nothing else.
 * Client: the client, then the Task type; a type that links to projects (Project) shows Project → Deliverable.
 * Ticket and SEO link to modules that come later, so they show nothing extra yet.
 */
export function TaskWorkFields({ value, onChange, lookups }: FieldProps & { lookups: Lookups }) {
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => onChange({ ...value, [k]: v });
  const client = value.kind === "client";
  const orgDomains = lookups.domains.filter((d) => d.organization_id === value.organization_id);
  const orgServices = lookups.services.filter((s) => s.organization_id === value.organization_id);
  const link = typeLinks(lookups.categories, value.category_id);
  const cleared = {
    organization_id: null,
    internal_project_id: null,
    domain_id: null,
    client_service_id: null,
    category_id: null,
    project_id: null,
    deliverable_id: null,
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Segmented
          className="flex h-9 w-full [&>button]:flex-1"
          value={value.kind}
          onChange={(k) => k !== value.kind && onChange({ ...value, ...cleared, kind: k })}
          options={[
            {
              value: "client",
              label: (
                <>
                  <Building2 /> Client
                </>
              ),
            },
            {
              value: "internal",
              label: (
                <>
                  <Briefcase /> Internal
                </>
              ),
            },
          ]}
        />
      </div>
      {client ? (
        <>
          <FormField label="Client" htmlFor="tk-org" className="sm:col-span-2">
            <Combobox
              id="tk-org"
              placeholder="Choose a client"
              options={lookups.organizations.map((o) => ({ value: o.id, label: o.name }))}
              value={value.organization_id ?? ""}
              onChange={(v) =>
                onChange({
                  ...value,
                  organization_id: v || null,
                  domain_id: null,
                  client_service_id: null,
                  project_id: null,
                  deliverable_id: null,
                })
              }
            />
          </FormField>
          <FormField label="Task type" htmlFor="tk-type" className="sm:col-span-2">
            <Combobox
              id="tk-type"
              placeholder="Choose a task type"
              options={opts(lookups.categories, value.category_id)}
              value={value.category_id ?? ""}
              onChange={(v) => {
                const id = v || null;
                const keep = typeLinks(lookups.categories, id) === "projects";
                onChange({
                  ...value,
                  category_id: id,
                  project_id: keep ? value.project_id : null,
                  deliverable_id: keep ? value.deliverable_id : null,
                });
              }}
            />
          </FormField>
          {link === "projects" && <ProjectPickers value={value} onChange={onChange} lookups={lookups} />}
          {value.organization_id && (orgDomains.length > 0 || orgServices.length > 0) && (
            <>
              <FormField label="Domain (optional)" htmlFor="tk-domain">
                <Combobox
                  id="tk-domain"
                  placeholder={orgDomains.length ? "Choose a domain" : "No domains for this client"}
                  disabled={!orgDomains.length}
                  options={opts(orgDomains)}
                  value={value.domain_id ?? ""}
                  onChange={(v) => set("domain_id", v || null)}
                />
              </FormField>
              <FormField label="Service (optional)" htmlFor="tk-service">
                <Combobox
                  id="tk-service"
                  placeholder={orgServices.length ? "Choose a service" : "No services for this client"}
                  disabled={!orgServices.length}
                  options={opts(orgServices)}
                  value={value.client_service_id ?? ""}
                  onChange={(v) => set("client_service_id", v || null)}
                />
              </FormField>
            </>
          )}
        </>
      ) : (
        <FormField label="Internal project" htmlFor="tk-project" className="sm:col-span-2">
          <Combobox
            id="tk-project"
            placeholder="Choose an internal project"
            options={opts(lookups.projects, value.internal_project_id)}
            value={value.internal_project_id ?? ""}
            onChange={(v) => set("internal_project_id", v || null)}
          />
        </FormField>
      )}
    </div>
  );
}

/** Right card: dates and repeats; `children` adds billable (managers, on New). */
export function TaskTimeFields({ value, onChange, children }: FieldProps & { children?: React.ReactNode }) {
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Scheduled on" htmlFor="tk-scheduled">
        <Input
          id="tk-scheduled"
          type="date"
          value={value.scheduled_on ?? ""}
          onChange={(e) => set("scheduled_on", e.target.value || null)}
        />
      </FormField>
      <FormField label="Due date" htmlFor="tk-due">
        <Input
          id="tk-due"
          type="date"
          value={value.due_on ?? ""}
          onChange={(e) => set("due_on", e.target.value || null)}
        />
      </FormField>
      <FormField label="Repeats" htmlFor="tk-recur">
        <Combobox
          id="tk-recur"
          clearable={false}
          options={Object.entries(RECURRENCE).map(([v, label]) => ({ value: v, label }))}
          value={value.recurrence}
          onChange={(v) => v && set("recurrence", v as TaskInput["recurrence"])}
        />
      </FormField>
      {value.recurrence !== "none" ? (
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Every" htmlFor="tk-every">
            <Input
              id="tk-every"
              type="number"
              min={1}
              value={value.recurrence_every}
              onChange={(e) => set("recurrence_every", Number(e.target.value))}
            />
          </FormField>
          <FormField label="Until (optional)" htmlFor="tk-until">
            <Input
              id="tk-until"
              type="date"
              value={value.recurrence_until ?? ""}
              onChange={(e) => set("recurrence_until", e.target.value || null)}
            />
          </FormField>
        </div>
      ) : (
        <div />
      )}
      {children}
    </div>
  );
}

/** Task type "Project": the client's open projects, then the picked project's deliverables. */
function ProjectPickers({ value, onChange, lookups }: FieldProps & { lookups: Lookups }) {
  const projects = lookups.clientProjects.filter(
    (p) => !!value.organization_id && p.organization_id === value.organization_id,
  );
  const deliverables = lookups.deliverables.filter((d) => d.project_id === value.project_id);
  return (
    <>
      <FormField label="Project" htmlFor="tk-pr-project" hint="The time counts on the project.">
        <Combobox
          id="tk-pr-project"
          placeholder={
            !value.organization_id
              ? "Choose the client first"
              : projects.length
                ? "Choose a project"
                : "No open projects for this client"
          }
          disabled={!projects.length && !value.project_id}
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
          value={value.project_id ?? ""}
          onChange={(v) => onChange({ ...value, project_id: v || null, deliverable_id: null })}
        />
      </FormField>
      {value.project_id ? (
        <FormField label="Deliverable (optional)" htmlFor="tk-pr-deliverable">
          <Combobox
            id="tk-pr-deliverable"
            placeholder={deliverables.length ? "Choose a deliverable" : "No deliverables"}
            disabled={!deliverables.length}
            options={deliverables.map((d) => ({ value: d.id, label: d.name, hint: d.stage ?? undefined }))}
            value={value.deliverable_id ?? ""}
            onChange={(v) => onChange({ ...value, deliverable_id: v || null })}
          />
        </FormField>
      ) : (
        <div />
      )}
    </>
  );
}
