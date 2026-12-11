import { Input, Textarea } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { RadioGroup } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/components/ui/form-field";
import type { Brand, Market, OrganizationInput } from "../api";

export const emptyOrganization = (brandId: OrganizationInput["brand_id"]): OrganizationInput => ({
  brand_id: brandId,
  market_id: null,
  name: "",
  kind: "direct",
  status: "active",
  needs_review: false,
  phone: "",
  website: "",
  address_line1: "",
  city: "",
  region: "",
  postal_code: "",
  country: "US",
  notes: "",
});

/** Fields of a client. `brands` has more than one entry only for Webstix staff. */
export function OrganizationFields({
  value,
  onChange,
  brands,
  markets,
  disabled,
}: {
  value: OrganizationInput;
  onChange: (v: OrganizationInput) => void;
  brands: Brand[];
  markets: Market[];
  disabled?: boolean;
}) {
  const set = <K extends keyof OrganizationInput>(k: K, v: OrganizationInput[K]) => onChange({ ...value, [k]: v });
  const brandMarkets = markets.filter(
    (m) => m.brand_id === value.brand_id && (m.is_active || m.id === value.market_id),
  );
  const text = (k: keyof OrganizationInput) => (value[k] as string | null) ?? "";
  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <FormField label="Name" htmlFor="org-name" className="sm:col-span-2">
        <Input id="org-name" required value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      {brands.length > 1 && (
        <FormField label="Company" htmlFor="org-brand">
          <Combobox
            id="org-brand"
            clearable={false}
            options={brands.map((b) => ({ value: b.id, label: b.name }))}
            value={value.brand_id}
            onChange={(v) => v && onChange({ ...value, brand_id: v as OrganizationInput["brand_id"], market_id: null })}
          />
        </FormField>
      )}
      {brandMarkets.length > 0 && (
        <FormField label="Market" htmlFor="org-market">
          <Combobox
            id="org-market"
            placeholder={value.brand_id === "webstix" ? "None" : "Choose a market"}
            options={brandMarkets.map((m) => ({ value: m.id, label: m.name }))}
            value={value.market_id ?? ""}
            onChange={(v) => set("market_id", v || null)}
          />
        </FormField>
      )}
      <FormField label="Type">
        <RadioGroup
          name="org-kind"
          className="h-9 items-center"
          value={value.kind}
          onChange={(v) => set("kind", v)}
          options={[
            { value: "direct", label: "Direct client" },
            { value: "partner", label: "Partner" },
          ]}
        />
      </FormField>
      <FormField label="Status">
        <Switch
          className="h-9 items-center"
          checked={value.status === "active"}
          onChange={(on) => set("status", on ? "active" : "inactive")}
          label={value.status === "active" ? "Active" : "Inactive"}
        />
      </FormField>
      <FormField label="Phone" htmlFor="org-phone">
        <Input id="org-phone" type="tel" value={text("phone")} onChange={(e) => set("phone", e.target.value)} />
      </FormField>
      <FormField label="Website" htmlFor="org-website">
        <Input
          id="org-website"
          placeholder="https://"
          value={text("website")}
          onChange={(e) => set("website", e.target.value)}
        />
      </FormField>
      <FormField label="Address" htmlFor="org-address" className="sm:col-span-2">
        <Input id="org-address" value={text("address_line1")} onChange={(e) => set("address_line1", e.target.value)} />
      </FormField>
      <FormField label="City" htmlFor="org-city">
        <Input id="org-city" value={text("city")} onChange={(e) => set("city", e.target.value)} />
      </FormField>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="State" htmlFor="org-region">
          <Input id="org-region" value={text("region")} onChange={(e) => set("region", e.target.value)} />
        </FormField>
        <FormField label="ZIP" htmlFor="org-zip">
          <Input id="org-zip" value={text("postal_code")} onChange={(e) => set("postal_code", e.target.value)} />
        </FormField>
        <FormField label="Country" htmlFor="org-country">
          <Input id="org-country" value={value.country} onChange={(e) => set("country", e.target.value)} />
        </FormField>
      </div>
      <FormField
        label="Internal notes"
        htmlFor="org-notes"
        hint="Staff only. Never shown to the client."
        className="sm:col-span-2"
      >
        <Textarea id="org-notes" value={text("notes")} onChange={(e) => set("notes", e.target.value)} />
      </FormField>
      {value.needs_review && (
        <Switch
          className="sm:col-span-2"
          checked={value.needs_review}
          onChange={(on) => set("needs_review", on)}
          label="Needs review"
          hint="Company or market unclear from the import. Switch off once checked."
        />
      )}
    </fieldset>
  );
}

/** Problems to fix before saving, or null. The database checks the same rules. */
export function organizationProblem(v: OrganizationInput): string | null {
  if (!v.name.trim()) return "Enter the client's name.";
  if (v.brand_id === "midwest" && !v.market_id && !v.needs_review) return "Choose the client's market.";
  return null;
}
