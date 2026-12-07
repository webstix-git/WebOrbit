import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Combobox } from "@/components/ui/combobox";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import type { BrandId } from "@/platform/types";
import { api, type ProfileRow, type RoleRow, type TeamInput, type TeamRow } from "../api";

export const personName = (p: ProfileRow) => p.display_name || p.full_name || p.email;

export const emptyTeam = (brand: BrandId): TeamInput => ({
  brand_id: brand,
  name: "",
  description: "",
  is_active: true,
  lead_ids: [],
  member_ids: [],
});

export const teamToInput = (t: TeamRow): TeamInput => ({
  brand_id: t.brand_id,
  name: t.name,
  description: t.description ?? "",
  is_active: t.is_active,
  lead_ids: t.team_members.filter((m) => m.is_lead).map((m) => m.profile_id),
  member_ids: t.team_members.filter((m) => !m.is_lead).map((m) => m.profile_id),
});

export function teamProblem(v: TeamInput): string | null {
  if (!v.name.trim()) return "Give the team a name.";
  if (v.lead_ids.length === 0) return "Pick at least one team lead.";
  return null;
}

/** Active staff of the team's company: the people who can be in it. */
export const staffOf = (people: ProfileRow[], brand: BrandId) =>
  people.filter((p) => p.kind === "staff" && p.status === "active" && p.brand_id === brand);

export function TeamFields({
  value,
  onChange,
  people,
}: {
  value: TeamInput;
  onChange: (v: TeamInput) => void;
  people: ProfileRow[];
}) {
  const options = staffOf(people, value.brand_id).map((p) => ({ value: p.id, label: personName(p), hint: p.email }));
  const set = <K extends keyof TeamInput>(k: K, v: TeamInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Team name" htmlFor="tm-name" className="sm:col-span-2">
        <Input id="tm-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <FormField label="Description" htmlFor="tm-desc" className="sm:col-span-2">
        <Textarea
          id="tm-desc"
          rows={2}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
      <FormField label="Team leads" htmlFor="tm-leads" hint="Leads see and manage the members' tasks, plans and time.">
        <Combobox
          id="tm-leads"
          multiple
          placeholder="Pick leads"
          options={options}
          value={value.lead_ids}
          onChange={(ids) =>
            onChange({ ...value, lead_ids: ids, member_ids: value.member_ids.filter((m) => !ids.includes(m)) })
          }
        />
      </FormField>
      <FormField label="Members" htmlFor="tm-members" hint="A person can be in more than one team.">
        <Combobox
          id="tm-members"
          multiple
          placeholder="Pick members"
          options={options.filter((o) => !value.lead_ids.includes(o.value))}
          value={value.member_ids}
          onChange={(ids) => set("member_ids", ids)}
        />
      </FormField>
      <div className="sm:col-span-2">
        <Switch
          checked={value.is_active}
          onChange={(v) => set("is_active", v)}
          label="Active"
          hint="An inactive team gives its leads no access to the members' work."
        />
      </div>
    </div>
  );
}

/**
 * Saves a team. Leads need the Manager role to see their team's work (their tasks scope is "team"), so a lead
 * without it is offered the role first.
 */
export function useSaveTeam() {
  const confirm = useConfirm();
  return async function saveTeam(v: TeamInput, roles: RoleRow[], people: ProfileRow[], id?: string) {
    const manager = roles.find((r) => r.brand_id === v.brand_id && r.key === "manager");
    if (manager && v.lead_ids.length) {
      const holders = new Set(await api.roleHolders(manager.id));
      const superRole = roles.find((r) => r.key === "super_admin");
      const supers = superRole ? new Set(await api.roleHolders(superRole.id)) : new Set<string>();
      const missing = v.lead_ids.filter((l) => !holders.has(l) && !supers.has(l));
      if (missing.length) {
        const names = missing.map((m) => people.find((p) => p.id === m)).map((p) => (p ? personName(p) : "?"));
        const ok = await confirm({
          title: `Give ${names.join(", ")} the Manager role?`,
          message: "Team leads need the Manager role to see their team's tasks, plans and time.",
          confirmLabel: "Give Manager role",
          tone: "default",
        });
        if (ok) await api.grantRole(missing, manager.id);
      }
    }
    return api.saveTeam(v, id);
  };
}
