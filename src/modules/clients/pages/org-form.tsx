import { Input, Select, Textarea } from "@/components/ui/field";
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

/** Fields of a client. `brands` has more than one entry only for WebStix staff. */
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
          <Select
            id="org-brand"
            value={value.brand_id}
            onChange={(e) =>
              onChange({ ...value, brand_id: e.target.value as OrganizationInput["brand_id"], market_id: null })
            }
          >
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      {brandMarkets.length > 0 && (
        <FormField label="Market" htmlFor="org-market">
          <Select
            id="org-market"
            value={value.market_id ?? ""}
            onChange={(e) => set("market_id", e.target.value || null)}
          >
            <option value="">{value.brand_id === "webstix" ? "None" : "Choose a market"}</option>
            {brandMarkets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <FormField label="Type" htmlFor="org-kind">
        <Select id="org-kind" value={value.kind} onChange={(e) => set("kind", e.target.value as "direct" | "partner")}>
          <option value="direct">Direct client</option>
          <option value="partner">Partner</option>
        </Select>
      </FormField>
      <FormField label="Status" htmlFor="org-status">
        <Select
          id="org-status"
          value={value.status}
          onChange={(e) => set("status", e.target.value as "active" | "inactive")}
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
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
        <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
          <input type="checkbox" checked={value.needs_review} onChange={(e) => set("needs_review", e.target.checked)} />
          Needs review (company or market unclear from the import). Untick once checked.
        </label>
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
