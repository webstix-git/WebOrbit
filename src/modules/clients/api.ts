import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import type { BrandId } from "@/platform/types";

export interface Organization {
  id: string;
  brand_id: BrandId;
  market_id: string | null;
  name: string;
  kind: "direct" | "partner";
  status: "active" | "inactive";
  needs_review: boolean;
  phone: string | null;
  website: string | null;
  address_line1: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country: string;
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
}
export type OrganizationInput = Omit<Organization, "id" | "deleted_at" | "created_at">;

export interface Contact {
  id: string;
  organization_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  job_title: string | null;
  is_primary: boolean;
  profile_id: string | null;
  notes: string | null;
}
export type ContactInput = Omit<Contact, "id" | "profile_id">;

export interface Brand {
  id: BrandId;
  name: string;
}
export interface Market {
  id: string;
  brand_id: BrandId;
  name: string;
  is_active: boolean;
}

const ORG_COLS =
  "id, brand_id, market_id, name, kind, status, needs_review, phone, website, address_line1, city, region, postal_code, country, notes, deleted_at, created_at";
const CONTACT_COLS =
  "id, organization_id, first_name, last_name, email, phone, mobile, job_title, is_primary, profile_id, notes";

const check = (res: { error: { message: string } | null }) => {
  if (res.error) throw new Error(res.error.message);
};
/** Run a write and throw on error, as a real Promise. */
const done = async (q: PromiseLike<{ error: { message: string } | null }>) => check(await q);

export const api = {
  organizations: () =>
    supabase.from("organizations").select(ORG_COLS).is("deleted_at", null).order("name").then(unwrap) as Promise<
      Organization[]
    >,
  organization: (id: string) =>
    supabase.from("organizations").select(ORG_COLS).eq("id", id).single().then(unwrap) as Promise<Organization>,
  createOrganization: (input: OrganizationInput) =>
    supabase.from("organizations").insert(input).select("id").single().then(unwrap) as Promise<{ id: string }>,
  updateOrganization: (id: string, input: Partial<OrganizationInput>) =>
    done(supabase.from("organizations").update(input).eq("id", id)),
  deleteOrganization: (id: string) =>
    done(supabase.from("organizations").update({ deleted_at: new Date().toISOString() }).eq("id", id)),

  contacts: (organizationId: string) =>
    supabase
      .from("contacts")
      .select(CONTACT_COLS)
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("first_name")
      .then(unwrap) as Promise<Contact[]>,
  /** Saving a primary contact first clears the old primary (one per organization). */
  saveContact: async (id: string | null, input: ContactInput) => {
    if (input.is_primary)
      check(
        await supabase
          .from("contacts")
          .update({ is_primary: false })
          .eq("organization_id", input.organization_id)
          .eq("is_primary", true)
          .neq("id", id ?? "00000000-0000-0000-0000-000000000000"),
      );
    const res = id
      ? await supabase.from("contacts").update(input).eq("id", id)
      : await supabase.from("contacts").insert(input);
    check(res);
  },
  deleteContact: (id: string) =>
    done(supabase.from("contacts").update({ deleted_at: new Date().toISOString() }).eq("id", id)),

  brands: () => supabase.from("brands").select("id, name").order("name").then(unwrap) as Promise<Brand[]>,
  markets: () =>
    supabase.from("markets").select("id, brand_id, name, is_active").order("name").then(unwrap) as Promise<Market[]>,
};

export function contactName(c: Pick<Contact, "first_name" | "last_name" | "email">) {
  return `${c.first_name} ${c.last_name}`.trim() || c.email || "Unnamed";
}

/** Empty strings from form inputs become null. */
export function blankToNull<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === "string" && v.trim() === "" ? null : v]),
  ) as T;
}
