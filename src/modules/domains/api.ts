import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";

export interface Domain {
  id: string;
  organization_id: string;
  name: string;
  registrar: string | null;
  expires_on: string | null;
  auto_renew: boolean | null;
  dns_provider: string | null;
  status: "active" | "inactive" | "transferred_out";
  last_renewed_at: string | null;
  notes: string | null;
  deleted_at: string | null;
}
export type DomainInput = Omit<Domain, "id" | "deleted_at" | "last_renewed_at">;
export interface OrgOption {
  id: string;
  name: string;
}
export interface ContactOption {
  id: string;
  organization_id: string;
  name: string;
  email: string | null;
  is_primary: boolean;
}
export interface DomainContact {
  contact_id: string;
  role: "primary" | "secondary" | "other";
}

const COLS =
  "id, organization_id, name, registrar, expires_on, auto_renew, dns_provider, status, last_renewed_at, notes, deleted_at";
const check = (res: { error: { message: string } | null }) => {
  if (res.error) throw new Error(res.error.message);
};
/** Run a write and throw on error, as a real Promise. */
const done = async (q: PromiseLike<{ error: { message: string } | null }>) => check(await q);

export const api = {
  domains: () =>
    supabase.from("domains").select(COLS).is("deleted_at", null).order("name").then(unwrap) as Promise<Domain[]>,
  domain: (id: string) => supabase.from("domains").select(COLS).eq("id", id).single().then(unwrap) as Promise<Domain>,
  create: (input: DomainInput) =>
    supabase.from("domains").insert(input).select("id").single().then(unwrap) as Promise<{ id: string }>,
  update: (id: string, input: Partial<DomainInput>) => done(supabase.from("domains").update(input).eq("id", id)),
  remove: (id: string) => done(supabase.from("domains").update({ deleted_at: new Date().toISOString() }).eq("id", id)),

  /** Client names come from the clients module's picker view. */
  organizations: () =>
    supabase.from("organization_options").select("id, name").order("name").then(unwrap) as Promise<OrgOption[]>,
  contacts: (organizationId: string) =>
    supabase
      .from("contact_options")
      .select("id, organization_id, name, email, is_primary")
      .eq("organization_id", organizationId)
      .order("name")
      .then(unwrap) as Promise<ContactOption[]>,
  domainContacts: (domainId: string) =>
    supabase.from("domain_contacts").select("contact_id, role").eq("domain_id", domainId).then(unwrap) as Promise<
      DomainContact[]
    >,
  addContact: (domainId: string, contactId: string, role: DomainContact["role"]) =>
    done(supabase.from("domain_contacts").insert({ domain_id: domainId, contact_id: contactId, role })),
  removeContact: (domainId: string, contactId: string) =>
    done(supabase.from("domain_contacts").delete().eq("domain_id", domainId).eq("contact_id", contactId)),
};

/** "Example.COM/ " -> "example.com"; strips scheme, www. and paths. */
export function cleanDomainName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");
}
