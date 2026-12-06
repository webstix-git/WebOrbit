import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";

export type BillingCycle = "one_time" | "monthly" | "annual" | "with_hosting";
export const CYCLE_LABEL: Record<BillingCycle, string> = {
  one_time: "One-time",
  monthly: "Monthly",
  annual: "Annual",
  with_hosting: "With hosting",
};

export interface Category {
  id: string;
  name: string;
  sort_order: number;
}
export interface Service {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  default_billing_cycle: BillingCycle;
  default_price: number | null;
  is_active: boolean;
}
export type ServiceInput = Omit<Service, "id">;

export interface ClientService {
  id: string;
  organization_id: string;
  service_id: string;
  domain_id: string | null;
  billing_cycle: BillingCycle;
  price: number | null;
  currency: string;
  start_date: string | null;
  end_date: string | null;
  next_renewal_on: string | null;
  status: "active" | "paused" | "cancelled";
  notes: string | null;
}
export type ClientServiceInput = Omit<ClientService, "id">;
export interface Option {
  id: string;
  name: string;
}

const CS_COLS =
  "id, organization_id, service_id, domain_id, billing_cycle, price, currency, start_date, end_date, next_renewal_on, status, notes";
const SVC_COLS = "id, category_id, name, description, default_billing_cycle, default_price, is_active";
const check = (res: { error: { message: string } | null }) => {
  if (res.error) throw new Error(res.error.message);
};
/** Run a write and throw on error, as a real Promise. */
const done = async (q: PromiseLike<{ error: { message: string } | null }>) => check(await q);

export const api = {
  clientServices: () =>
    supabase
      .from("client_services")
      .select(CS_COLS)
      .is("deleted_at", null)
      .order("next_renewal_on", { nullsFirst: false })
      .then(unwrap) as Promise<ClientService[]>,
  clientService: (id: string) =>
    supabase.from("client_services").select(CS_COLS).eq("id", id).single().then(unwrap) as Promise<ClientService>,
  createClientService: (input: ClientServiceInput) =>
    supabase.from("client_services").insert(input).select("id").single().then(unwrap) as Promise<{ id: string }>,
  updateClientService: (id: string, input: ClientServiceInput) =>
    done(supabase.from("client_services").update(input).eq("id", id)),
  removeClientService: (id: string) =>
    done(supabase.from("client_services").update({ deleted_at: new Date().toISOString() }).eq("id", id)),

  categories: () =>
    supabase
      .from("service_categories")
      .select("id, name, sort_order")
      .order("sort_order")
      .order("name")
      .then(unwrap) as Promise<Category[]>,
  saveCategory: async (id: string | null, name: string) =>
    check(
      id
        ? await supabase.from("service_categories").update({ name }).eq("id", id)
        : await supabase.from("service_categories").insert({ name }),
    ),
  services: () => supabase.from("services").select(SVC_COLS).order("name").then(unwrap) as Promise<Service[]>,
  saveService: async (id: string | null, input: ServiceInput) =>
    check(
      id ? await supabase.from("services").update(input).eq("id", id) : await supabase.from("services").insert(input),
    ),

  /** Names from the clients and domains modules' tables (read only, RLS applies). */
  organizations: () =>
    supabase.from("organization_options").select("id, name").order("name").then(unwrap) as Promise<Option[]>,
  domains: () =>
    supabase.from("domain_options").select("id, name, organization_id").order("name").then(unwrap) as Promise<
      (Option & { organization_id: string })[]
    >,
};

export function money(v: number | null, currency = "USD") {
  if (v === null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(v);
}
