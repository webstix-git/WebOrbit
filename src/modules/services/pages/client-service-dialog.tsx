import { useState } from "react";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import {
  api,
  CYCLE_LABEL,
  type BillingCycle,
  type ClientService,
  type ClientServiceInput,
  type Option,
  type Service,
} from "../api";

export function ClientServiceDialog({
  row,
  clientId,
  orgs,
  services,
  domains,
  onClose,
  onSaved,
}: {
  row: ClientService | null;
  clientId: string;
  orgs: Option[];
  services: Service[];
  domains: (Option & { organization_id: string })[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const canEdit = usePermission(row ? "services.edit" : "services.create");
  const canDelete = usePermission("services.delete");
  const [v, setV] = useState<ClientServiceInput>(() =>
    row
      ? (({ id: _id, ...rest }) => rest)(row)
      : {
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
        },
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ClientServiceInput>(k: K, val: ClientServiceInput[K]) => setV({ ...v, [k]: val });
  const clientDomains = domains.filter((d) => d.organization_id === v.organization_id);

  function chooseService(id: string) {
    const s = services.find((x) => x.id === id);
    setV({
      ...v,
      service_id: id,
      billing_cycle: row || !s ? v.billing_cycle : s.default_billing_cycle,
      price: row || !s ? v.price : s.default_price,
    });
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  function save() {
    if (!v.organization_id) return setError("Choose the client.");
    if (!v.service_id) return setError("Choose the service.");
    return run(() => api.saveClientService(row?.id ?? null, { ...v, notes: v.notes?.trim() || null }));
  }

  return (
    <Dialog
      title={row ? "Edit client service" : "Add service to a client"}
      onClose={onClose}
      footer={
        <>
          {row && canDelete && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={busy}
              onClick={() => void run(() => api.removeClientService(row.id))}
            >
              Remove
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {canEdit && (
            <Button disabled={busy} onClick={() => void save()}>
              Save
            </Button>
          )}
        </>
      }
    >
      <ErrorNote error={error} />
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <FormField label="Client" htmlFor="cs-org">
          <Select
            id="cs-org"
            value={v.organization_id}
            onChange={(e) => setV({ ...v, organization_id: e.target.value, domain_id: null })}
          >
            <option value="">Choose a client</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Service" htmlFor="cs-svc">
          <Select id="cs-svc" value={v.service_id} onChange={(e) => chooseService(e.target.value)}>
            <option value="">Choose a service</option>
            {services
              .filter((s) => s.is_active || s.id === v.service_id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
        </FormField>
        <FormField label="Domain" htmlFor="cs-domain" hint="Optional: for hosting, care plans and the like.">
          <Select id="cs-domain" value={v.domain_id ?? ""} onChange={(e) => set("domain_id", e.target.value || null)}>
            <option value="">None</option>
            {clientDomains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Billing" htmlFor="cs-cycle">
          <Select
            id="cs-cycle"
            value={v.billing_cycle}
            onChange={(e) => set("billing_cycle", e.target.value as BillingCycle)}
          >
            {Object.entries(CYCLE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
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
        <FormField label="Status" htmlFor="cs-status">
          <Select
            id="cs-status"
            value={v.status}
            onChange={(e) => set("status", e.target.value as ClientServiceInput["status"])}
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="cancelled">Cancelled</option>
          </Select>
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
      </fieldset>
    </Dialog>
  );
}
