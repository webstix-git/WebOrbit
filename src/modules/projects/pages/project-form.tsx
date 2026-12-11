import { Briefcase, Code2, Globe, Search } from "lucide-react";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import {
  api,
  type Option,
  type Person,
  type Project,
  type ProjectInput,
  type ProjectStatus,
  type ProjectType,
  type Stage,
  type Template,
} from "../api";
import { hoursToMinutes, minutesToHours, NEW_TYPES, TYPES } from "../lib";

export interface Lookups {
  organizations: Option[];
  people: Person[];
  statuses: ProjectStatus[];
  stages: Stage[];
  templates: Template[];
}

export const loadLookups = async (): Promise<Lookups> => {
  const [organizations, people, statuses, stages, templates] = await Promise.all([
    api.organizations(),
    api.people(),
    api.statuses(),
    api.stages(),
    api.templates(),
  ]);
  return { organizations, people, statuses, stages, templates };
};

export const personName = (people: readonly Person[], id: string | null | undefined) =>
  people.find((p) => p.id === id)?.name ?? (id ? "Former staff" : "");

export const emptyProject = (me: string): ProjectInput => ({
  name: "",
  description: "",
  type: "website_quick",
  organization_id: null,
  status_id: null,
  sales_rep_id: null,
  estimate_low_minutes: null,
  estimate_high_minutes: null,
  start_on: null,
  target_on: null,
  next_step_text: null,
  next_step_owner_id: null,
  next_step_due_on: null,
  owners: [me],
  members: [],
});

export function projectToInput(p: Project): ProjectInput {
  const staff = p.project_members.filter((m) => m.profile_id);
  return {
    name: p.name,
    description: p.description,
    type: p.type,
    organization_id: p.organization_id,
    status_id: p.status_id,
    sales_rep_id: p.sales_rep_id,
    estimate_low_minutes: p.estimate_low_minutes,
    estimate_high_minutes: p.estimate_high_minutes,
    start_on: p.start_on,
    target_on: p.target_on,
    next_step_text: p.next_step_text,
    next_step_owner_id: p.next_step_owner_id,
    next_step_due_on: p.next_step_due_on,
    owners: staff.filter((m) => m.is_owner).map((m) => m.profile_id!),
    members: staff.filter((m) => !m.is_owner).map((m) => m.profile_id!),
  };
}

export function projectProblem(v: ProjectInput): string | null {
  if (!v.name.trim()) return "Give the project a name.";
  if (v.type !== "internal" && !v.organization_id) return "Choose the client.";
  if (v.owners.length === 0) return "Choose at least one owner.";
  if (
    v.estimate_low_minutes != null &&
    v.estimate_high_minutes != null &&
    v.estimate_high_minutes < v.estimate_low_minutes
  )
    return "The high estimate is below the low one.";
  if (v.start_on && v.target_on && v.target_on < v.start_on) return "The target date is before the start date.";
  return null;
}

const TYPE_ICON: Record<ProjectType, React.ReactNode> = {
  website_quick: <Code2 />,
  website_regular: <Globe />,
  seo: <Search />,
  internal: <Briefcase />,
};

type FieldProps = { value: ProjectInput; onChange: (v: ProjectInput) => void; lookups: Lookups };

/** Type of project (New: left card, with the template). */
export function TypeField({ value, onChange }: Omit<FieldProps, "lookups">) {
  return (
    <FormField label="Type">
      <RadioGroup
        name="pr-type"
        value={value.type}
        onChange={(type) =>
          onChange({ ...value, type, organization_id: type === "internal" ? null : value.organization_id })
        }
        options={(value.type === "seo" ? [...NEW_TYPES, "seo" as const] : NEW_TYPES).map((t) => ({
          value: t,
          label: (
            <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:text-ink-400">
              {TYPE_ICON[t]}
              {TYPES[t]}
            </span>
          ),
        }))}
      />
    </FormField>
  );
}

/** What the project is, for whom, who runs it, estimate and dates (same on New and Edit). */
export function ProjectFields({
  value,
  onChange,
  lookups,
  brandId,
  showType,
}: FieldProps & { brandId?: string; showType?: boolean }) {
  const set = <K extends keyof ProjectInput>(k: K, v: ProjectInput[K]) => onChange({ ...value, [k]: v });
  const people: ComboOption[] = lookups.people.map((p) => ({ value: p.id, label: p.name }));
  const statuses = lookups.statuses
    .filter((s) => (!brandId || s.brand_id === brandId) && (s.is_active || s.id === value.status_id))
    .map((s) => ({ value: s.id, label: s.name }));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {showType && <TypeField value={value} onChange={onChange} />}
      <FormField label="Project name" htmlFor="pr-name" className="sm:col-span-2">
        <Input id="pr-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      {value.type !== "internal" && (
        <FormField label="Client" htmlFor="pr-client" className="sm:col-span-2">
          <Combobox
            id="pr-client"
            options={lookups.organizations.map((o) => ({ value: o.id, label: o.name }))}
            value={value.organization_id ?? ""}
            onChange={(v) => set("organization_id", v || null)}
            placeholder="Choose the client"
          />
        </FormField>
      )}
      <FormField label="Description" htmlFor="pr-desc" className="sm:col-span-2">
        <Textarea
          id="pr-desc"
          rows={3}
          value={value.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
      <FormField label="Owners" htmlFor="pr-owners">
        <Combobox
          id="pr-owners"
          multiple
          options={people}
          value={value.owners}
          onChange={(owners) =>
            onChange({ ...value, owners, members: value.members.filter((m) => !owners.includes(m)) })
          }
        />
      </FormField>
      <FormField label="Team members" htmlFor="pr-members">
        <Combobox
          id="pr-members"
          multiple
          options={people.filter((p) => !value.owners.includes(p.value))}
          value={value.members}
          onChange={(members) => set("members", members)}
        />
      </FormField>
      <FormField label="Sales rep" htmlFor="pr-sales">
        <Combobox
          id="pr-sales"
          options={people}
          value={value.sales_rep_id ?? ""}
          onChange={(v) => set("sales_rep_id", v || null)}
        />
      </FormField>
      {brandId && (
        <FormField label="Status" htmlFor="pr-status">
          <Combobox
            id="pr-status"
            options={statuses}
            value={value.status_id ?? ""}
            clearable={false}
            onChange={(v) => set("status_id", v || null)}
          />
        </FormField>
      )}
      <FormField label="Estimate, low (hours)" htmlFor="pr-low" hint="The range agreed with the client">
        <Input
          id="pr-low"
          inputMode="decimal"
          defaultValue={minutesToHours(value.estimate_low_minutes)}
          onChange={(e) => set("estimate_low_minutes", hoursToMinutes(e.target.value))}
        />
      </FormField>
      <FormField label="Estimate, high (hours)" htmlFor="pr-high">
        <Input
          id="pr-high"
          inputMode="decimal"
          defaultValue={minutesToHours(value.estimate_high_minutes)}
          onChange={(e) => set("estimate_high_minutes", hoursToMinutes(e.target.value))}
        />
      </FormField>
      <FormField label="Start" htmlFor="pr-start">
        <Input
          id="pr-start"
          type="date"
          value={value.start_on ?? ""}
          onChange={(e) => set("start_on", e.target.value || null)}
        />
      </FormField>
      <FormField label="Target launch" htmlFor="pr-target">
        <Input
          id="pr-target"
          type="date"
          value={value.target_on ?? ""}
          onChange={(e) => set("target_on", e.target.value || null)}
        />
      </FormField>
    </div>
  );
}

/** Next step: what happens next, who, by when (shown on the status card). */
export function NextStepFields({ value, onChange, lookups }: FieldProps) {
  const set = <K extends keyof ProjectInput>(k: K, v: ProjectInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Next step" htmlFor="pr-next" className="sm:col-span-2">
        <Input
          id="pr-next"
          value={value.next_step_text ?? ""}
          placeholder="e.g. Send the first draft to the client"
          onChange={(e) => set("next_step_text", e.target.value)}
        />
      </FormField>
      <FormField label="Who" htmlFor="pr-next-owner">
        <Combobox
          id="pr-next-owner"
          options={lookups.people.map((p) => ({ value: p.id, label: p.name }))}
          value={value.next_step_owner_id ?? ""}
          onChange={(v) => set("next_step_owner_id", v || null)}
        />
      </FormField>
      <FormField label="By" htmlFor="pr-next-due">
        <Input
          id="pr-next-due"
          type="date"
          value={value.next_step_due_on ?? ""}
          onChange={(e) => set("next_step_due_on", e.target.value || null)}
        />
      </FormField>
    </div>
  );
}
