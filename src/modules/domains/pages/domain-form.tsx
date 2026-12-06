import { Input, Select, Textarea } from "@/components/ui/field";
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
        <Select id="dm-org" value={value.organization_id} onChange={(e) => set("organization_id", e.target.value)}>
          <option value="">Choose a client</option>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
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
      <FormField label="Auto-renew" htmlFor="dm-auto">
        <Select
          id="dm-auto"
          value={value.auto_renew === null ? "" : String(value.auto_renew)}
          onChange={(e) => set("auto_renew", e.target.value === "" ? null : e.target.value === "true")}
        >
          <option value="">Unknown</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </Select>
      </FormField>
      <FormField label="DNS hosted at" htmlFor="dm-dns">
        <Input id="dm-dns" value={text("dns_provider")} onChange={(e) => set("dns_provider", e.target.value)} />
      </FormField>
      <FormField label="Status" htmlFor="dm-status">
        <Select
          id="dm-status"
          value={value.status}
          onChange={(e) => set("status", e.target.value as DomainInput["status"])}
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="transferred_out">Transferred out</option>
        </Select>
      </FormField>
      <FormField label="Internal notes" htmlFor="dm-notes" className="sm:col-span-2">
        <Textarea id="dm-notes" value={text("notes")} onChange={(e) => set("notes", e.target.value)} />
      </FormField>
    </fieldset>
  );
}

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
