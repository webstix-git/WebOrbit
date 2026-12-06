import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import type { Area, BrandId, PermissionScope, ProfileKind } from "@/platform/types";

export interface ProfileRow {
  id: string;
  email: string;
  kind: ProfileKind;
  brand_id: BrandId;
  full_name: string;
  display_name: string | null;
  status: "invited" | "active" | "deactivated";
  timezone: string;
  manager_id: string | null;
  created_at: string;
}
export interface RoleRow {
  id: string;
  key: string;
  brand_id: BrandId;
  area: Area;
  name: string;
  description: string | null;
  is_system: boolean;
}
export interface MarketRow {
  id: string;
  brand_id: BrandId;
  name: string;
  country: string;
  timezone: string;
  is_active: boolean;
}
export interface PermissionRow {
  module_id: string;
  action: string;
}
export interface RolePermissionRow {
  role_id: string;
  module_id: string;
  action: string;
  scope: PermissionScope;
}

const PROFILE_COLS = "id, email, kind, brand_id, full_name, display_name, status, timezone, manager_id, created_at";

export const api = {
  profiles: () =>
    supabase.from("profiles").select(PROFILE_COLS).order("full_name").then(unwrap) as Promise<ProfileRow[]>,
  profile: (id: string) =>
    supabase.from("profiles").select(PROFILE_COLS).eq("id", id).single().then(unwrap) as Promise<ProfileRow>,
  roles: () =>
    supabase
      .from("roles")
      .select("id, key, brand_id, area, name, description, is_system")
      .order("brand_id")
      .order("area")
      .order("name")
      .then(unwrap) as Promise<RoleRow[]>,
  markets: () =>
    supabase
      .from("markets")
      .select("id, brand_id, name, country, timezone, is_active")
      .order("brand_id")
      .order("name")
      .then(unwrap) as Promise<MarketRow[]>,
  userRoles: (profileId: string) =>
    supabase
      .from("user_roles")
      .select("role_id")
      .eq("profile_id", profileId)
      .then(unwrap)
      .then((r) => (r as { role_id: string }[]).map((x) => x.role_id)),
  userMarkets: (profileId: string) =>
    supabase
      .from("profile_markets")
      .select("market_id")
      .eq("profile_id", profileId)
      .then(unwrap)
      .then((r) => (r as { market_id: string }[]).map((x) => x.market_id)),
  permissions: () =>
    supabase.from("permissions").select("module_id, action").order("module_id").order("action").then(unwrap) as Promise<
      PermissionRow[]
    >,
  rolePermissions: (roleId: string) =>
    supabase
      .from("role_permissions")
      .select("role_id, module_id, action, scope")
      .eq("role_id", roleId)
      .then(unwrap) as Promise<RolePermissionRow[]>,
};

/** Calls the invite-user Edge Function (supabase/functions/invite-user). */
export async function inviteUser(input: {
  email: string;
  full_name: string;
  kind: ProfileKind;
  brand_id: BrandId;
  role_ids: string[];
  market_ids: string[];
}) {
  const { data, error } = await supabase.functions.invoke("invite-user", {
    body: { ...input, redirect_to: `${window.location.origin}/set-password` },
  });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  return data as { id: string };
}
