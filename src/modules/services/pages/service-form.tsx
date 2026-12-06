import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Combobox } from "@/components/ui/combobox";
import { RadioGroup } from "@/components/ui/radio-group";
import { CYCLE_LABEL, type BillingCycle, type ClientServiceInput, type Option, type Service } from "../api";

export const CS_STATUS = { active: "Active", paused: "Paused", cancelled: "Cancelled" } as const;

export const emptyClientService = (clientId = ""): ClientServiceInput => ({
  organization_id: clientId,
  service_id: "",
  domain_id: null,
  billing_cycle: "monthly",
  price: null,
  currency: "USD",
  start_date: new Date().toISOString().slice(0, 10),
  end_date: null,
  next_renewal_on: null,
  status: "active",
  notes: null,
});

export function clientServiceProblem(v: ClientServiceInput): string | null {
  if (!v.organization_id) return "Choose the client.";
  if (!v.service_id) return "Choose the service.";
  return null;
}

/** Fields of a client service. `isNew`: picking a service fills its default billing and price. */
export function ClientServiceFields({
  value: v,
  onChange,
  orgs,
  services,
  domains,
  isNew,
}: {
  value: ClientServiceInput;
  onChange: (v: ClientServiceInput) => void;
  orgs: Option[];
  services: Service[];
  domains: (Option & { organization_id: string })[];
  isNew?: boolean;
}) {
  const set = <K extends keyof ClientServiceInput>(k: K, val: ClientServiceInput[K]) => onChange({ ...v, [k]: val });
  const clientDomains = domains.filter((d) => d.organization_id === v.organization_id);
  function chooseService(id: string) {
    const s = services.find((x) => x.id === id);
    onChange({
      ...v,
      service_id: id,
      billing_cycle: !isNew || !s ? v.billing_cycle : s.default_billing_cycle,
      price: !isNew || !s ? v.price : s.default_price,
    });
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Client" htmlFor="cs-org">
        <Combobox
          id="cs-org"
          placeholder="Choose a client"
          options={orgs.map((o) => ({ value: o.id, label: o.name }))}
          value={v.organization_id}
          onChange={(id) => onChange({ ...v, organization_id: id, domain_id: null })}
        />
      </FormField>
      <FormField label="Service" htmlFor="cs-svc">
        <Combobox
          id="cs-svc"
          placeholder="Choose a service"
          options={services
            .filter((s) => s.is_active || s.id === v.service_id)
            .map((s) => ({ value: s.id, label: s.name }))}
          value={v.service_id}
          onChange={chooseService}
        />
      </FormField>
      <FormField label="Domain" htmlFor="cs-domain" hint="Optional: for hosting, care plans and the like.">
        <Combobox
          id="cs-domain"
          placeholder={v.organization_id ? "None" : "Choose the client first"}
          disabled={!v.organization_id}
          options={clientDomains.map((d) => ({ value: d.id, label: d.name }))}
          value={v.domain_id ?? ""}
          onChange={(id) => set("domain_id", id || null)}
        />
      </FormField>
      <FormField label="Price (USD)" htmlFor="cs-price">
        <Input
          id="cs-price"
          type="number"
          min="0"
          step="0.01"
          value={v.price ?? ""}
          onChange={(e) => set("price", e.target.value === "" ? null : Number(e.target.value))}
        />
      </FormField>
      <FormField label="Billing" className="sm:col-span-2">
        <RadioGroup
          name="cs-cycle"
          value={v.billing_cycle}
          onChange={(c) => set("billing_cycle", c)}
          options={Object.entries(CYCLE_LABEL).map(([k, label]) => ({ value: k as BillingCycle, label }))}
        />
      </FormField>
      <FormField label="Status" className="sm:col-span-2">
        <RadioGroup
          name="cs-status"
          value={v.status}
          onChange={(st) => set("status", st)}
          options={Object.entries(CS_STATUS).map(([k, label]) => ({
            value: k as ClientServiceInput["status"],
            label,
          }))}
        />
      </FormField>
      <FormField label="Start date" htmlFor="cs-start">
        <Input
          id="cs-start"
          type="date"
          value={v.start_date ?? ""}
          onChange={(e) => set("start_date", e.target.value || null)}
        />
      </FormField>
      <FormField label="Next renewal" htmlFor="cs-renew" hint="Leave empty to work it out from the start date.">
        <Input
          id="cs-renew"
          type="date"
          disabled={v.billing_cycle === "one_time"}
          value={v.next_renewal_on ?? ""}
          onChange={(e) => set("next_renewal_on", e.target.value || null)}
        />
      </FormField>
      <FormField label="End date" htmlFor="cs-end">
        <Input
          id="cs-end"
          type="date"
          value={v.end_date ?? ""}
          onChange={(e) => set("end_date", e.target.value || null)}
        />
      </FormField>
      <FormField label="Internal notes" htmlFor="cs-notes" className="sm:col-span-2">
        <Textarea id="cs-notes" value={v.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
      </FormField>
    </div>
  );
}
