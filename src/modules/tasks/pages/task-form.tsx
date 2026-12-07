import { Building2, Briefcase } from "lucide-react";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { RadioGroup } from "@/components/ui/radio-group";
import {
  api,
  type DeliverableOption,
  type ListItem,
  type Option,
  type Person,
  type ProjectOption,
  type TaskInput,
} from "../api";
import { RECURRENCE, STATUS } from "../lib";

/** Everything the task screens look names up in. */
export interface Lookups {
  people: Person[];
  organizations: Option[];
  domains: Option[];
  services: Option[];
  types: ListItem[];
  categories: ListItem[];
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
      api.list("task_categories"),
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

export const emptyTask = (me: string, today: string): TaskInput => ({
  name: "",
  description: "",
  type_id: null,
  category_id: null,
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
  if (v.kind === "client" && !v.organization_id) return "Choose the client.";
  if (v.kind === "internal" && !v.internal_project_id) return "Choose the internal project.";
  if (!v.owner_id) return "Choose who owns the task.";
  if (v.due_on && v.scheduled_on && v.due_on < v.scheduled_on) return "The due date is before the scheduled date.";
  if (v.recurrence !== "none" && (!Number.isInteger(v.recurrence_every) || v.recurrence_every < 1))
    return "Repeat every must be 1 or more.";
  return null;
}

const opts = (rows: { id: string; name: string; is_active?: boolean }[], keep?: string | null): ComboOption[] =>
  rows.filter((r) => r.is_active !== false || r.id === keep).map((r) => ({ value: r.id, label: r.name }));

type FieldProps = { value: TaskInput; onChange: (v: TaskInput) => void };

/** Left card: what the task is and who does it (same on New and Edit). */
export function TaskDetailsFields({ value, onChange, lookups }: FieldProps & { lookups: Lookups }) {
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => onChange({ ...value, [k]: v });
  const people = lookups.people.map((p) => ({ value: p.id, label: p.name }));
  const orgDomains = lookups.domains.filter((d) => d.organization_id === value.organization_id);
  const orgServices = lookups.services.filter((s) => s.organization_id === value.organization_id);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Task name" htmlFor="tk-name" className="sm:col-span-2">
        <Input id="tk-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <FormField label="Task description" htmlFor="tk-desc" className="sm:col-span-2">
        <Textarea
          id="tk-desc"
          rows={5}
          value={value.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
      <FormField label="Project type">
        <Segmented
          className="flex h-9 w-full"
          value={value.kind}
          onChange={(k) => set("kind", k)}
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
      </FormField>
      {value.kind === "client" ? (
        <FormField label="Which client?" htmlFor="tk-org">
          <Combobox
            id="tk-org"
            placeholder="Choose a client"
            options={opts(lookups.organizations)}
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
      ) : (
        <FormField label="Which internal project?" htmlFor="tk-project">
          <Combobox
            id="tk-project"
            placeholder="Choose a project"
            options={opts(lookups.projects, value.internal_project_id)}
            value={value.internal_project_id ?? ""}
            onChange={(v) => set("internal_project_id", v || null)}
          />
        </FormField>
      )}
      {value.kind === "client" && value.organization_id && (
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
      <ProjectPickers value={value} onChange={onChange} lookups={lookups} />
      <FormField label="Type" htmlFor="tk-type">
        <Combobox
          id="tk-type"
          placeholder="Choose a type"
          options={opts(lookups.types, value.type_id)}
          value={value.type_id ?? ""}
          onChange={(v) => set("type_id", v || null)}
        />
      </FormField>
      <FormField label="Category" htmlFor="tk-category">
        <Combobox
          id="tk-category"
          placeholder="Choose a category"
          options={opts(lookups.categories, value.category_id)}
          value={value.category_id ?? ""}
          onChange={(v) => set("category_id", v || null)}
        />
      </FormField>
      <FormField label="Owner" htmlFor="tk-owner" hint="Responsible for the task.">
        <Combobox
          id="tk-owner"
          clearable={false}
          options={people}
          value={value.owner_id}
          onChange={(v) => v && set("owner_id", v)}
        />
      </FormField>
      <FormField label="Assigned to" htmlFor="tk-assignees" hint="Everyone who works on it.">
        <Combobox
          id="tk-assignees"
          multiple
          placeholder="Choose people"
          options={people}
          value={value.assignees}
          onChange={(v) => set("assignees", v)}
        />
      </FormField>
      <FormField label="Status">
        <RadioGroup
          name="tk-status"
          className="min-h-9 items-center"
          value={value.status}
          onChange={(v) => set("status", v)}
          options={Object.entries(STATUS).map(([k, s]) => ({ value: k as TaskInput["status"], label: s.label }))}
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

/**
 * Projects app link: Project, then Deliverable (both optional). Client tasks pick from the client's projects,
 * internal tasks from internal projects. Hidden when there is nothing to pick.
 */
function ProjectPickers({ value, onChange, lookups }: FieldProps & { lookups: Lookups }) {
  const projects = lookups.clientProjects.filter((p) =>
    value.kind === "client"
      ? !!value.organization_id && p.organization_id === value.organization_id
      : p.type === "internal",
  );
  const deliverables = lookups.deliverables.filter((d) => d.project_id === value.project_id);
  if (!projects.length && !value.project_id) return null;
  return (
    <>
      <FormField
        label="Project (optional)"
        htmlFor="tk-pr-project"
        hint="Projects app: the time counts on the project."
      >
        <Combobox
          id="tk-pr-project"
          placeholder="Choose a project"
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
          value={value.project_id ?? ""}
          onChange={(v) => onChange({ ...value, project_id: v || null, deliverable_id: null })}
        />
      </FormField>
      <FormField label="Deliverable (optional)" htmlFor="tk-pr-deliverable">
        <Combobox
          id="tk-pr-deliverable"
          placeholder={
            !value.project_id
              ? "Choose the project first"
              : deliverables.length
                ? "Choose a deliverable"
                : "No deliverables"
          }
          disabled={!value.project_id || !deliverables.length}
          options={deliverables.map((d) => ({ value: d.id, label: d.name, hint: d.stage ?? undefined }))}
          value={value.deliverable_id ?? ""}
          onChange={(v) => onChange({ ...value, deliverable_id: v || null })}
        />
      </FormField>
    </>
  );
}
