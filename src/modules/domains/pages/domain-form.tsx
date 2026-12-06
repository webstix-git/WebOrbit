import { Input, Textarea } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { RadioGroup } from "@/components/ui/radio-group";
import { FormField } from "@/components/ui/form-field";
import { Badge } from "@/components/ui/badge";
import { daysUntil, formatDate } from "@/lib/utils";
import type { DomainInput, OrgOption } from "../api";

export const emptyDomain = (organizationId = ""): DomainInput => ({
  organization_id: organizationId,
  name: "",
  registrar: "",
  expires_on: null,
  auto_renew: null,
  dns_provider: "",
  status: "active",
  notes: "",
});

export function DomainFields({
  value,
  onChange,
  organizations,
  disabled,
}: {
  value: DomainInput;
  onChange: (v: DomainInput) => void;
  organizations: OrgOption[];
  disabled?: boolean;
}) {
  const set = <K extends keyof DomainInput>(k: K, v: DomainInput[K]) => onChange({ ...value, [k]: v });
  const text = (k: keyof DomainInput) => (value[k] as string | null) ?? "";
  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <FormField label="Domain" htmlFor="dm-name" hint="Without www or https://, e.g. example.com">
        <Input id="dm-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <FormField label="Client" htmlFor="dm-org">
        <Combobox
          id="dm-org"
          placeholder="Choose a client"
          disabled={disabled}
          options={organizations.map((o) => ({ value: o.id, label: o.name }))}
          value={value.organization_id}
          onChange={(v) => set("organization_id", v)}
        />
      </FormField>
      <FormField label="Registrar" htmlFor="dm-registrar">
        <Input id="dm-registrar" value={text("registrar")} onChange={(e) => set("registrar", e.target.value)} />
      </FormField>
      <FormField label="Expires on" htmlFor="dm-expires">
        <Input
          id="dm-expires"
          type="date"
          value={value.expires_on ?? ""}
          onChange={(e) => set("expires_on", e.target.value || null)}
        />
      </FormField>
      <FormField label="Auto-renew">
        <RadioGroup
          name="dm-auto"
          className="h-9 items-center"
          value={value.auto_renew === null ? "unknown" : value.auto_renew ? "yes" : "no"}
          onChange={(v) => set("auto_renew", v === "unknown" ? null : v === "yes")}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
            { value: "unknown", label: "Unknown" },
          ]}
        />
      </FormField>
      <FormField label="DNS hosted at" htmlFor="dm-dns">
        <Input id="dm-dns" value={text("dns_provider")} onChange={(e) => set("dns_provider", e.target.value)} />
      </FormField>
      <FormField label="Status" className="sm:col-span-2">
        <RadioGroup
          name="dm-status"
          value={value.status}
          onChange={(v) => set("status", v)}
          options={Object.entries(DOMAIN_STATUS).map(([k, label]) => ({ value: k as DomainInput["status"], label }))}
        />
      </FormField>
      <FormField label="Internal notes" htmlFor="dm-notes" className="sm:col-span-2">
        <Textarea id="dm-notes" value={text("notes")} onChange={(e) => set("notes", e.target.value)} />
      </FormField>
    </fieldset>
  );
}

export const DOMAIN_STATUS = { active: "Active", inactive: "Inactive", transferred_out: "Transferred out" } as const;

export function domainProblem(v: DomainInput): string | null {
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$/.test(v.name)) return "Enter a domain like example.com.";
  if (!v.organization_id) return "Choose the client.";
  return null;
}

/** Expiry as a coloured badge: past = red-ish, within 30 days = amber, within 90 = blue. */
export function ExpiryBadge({ date }: { date: string | null }) {
  if (!date) return <span className="text-ink-400">—</span>;
  const days = daysUntil(date);
  const label = formatDate(date);
  if (days < 0) return <Badge tone="brand">Expired {label}</Badge>;
  if (days <= 30)
    return (
      <Badge tone="amber">
        {label} · {days}d
      </Badge>
    );
  if (days <= 90) return <Badge tone="blue">{label}</Badge>;
  return <span className="text-ink-700">{label}</span>;
}
