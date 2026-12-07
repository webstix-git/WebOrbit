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
export interface TeamMemberRow {
  id: string;
  team_id: string;
  profile_id: string;
  is_lead: boolean;
}
export interface TeamRow {
  id: string;
  brand_id: BrandId;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  team_members: TeamMemberRow[];
}
export interface TeamInput {
  brand_id: BrandId;
  name: string;
  description: string;
  is_active: boolean;
  lead_ids: string[];
  member_ids: string[];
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

const TEAM_COLS =
  "id, brand_id, name, description, is_active, created_at, team_members(id, team_id, profile_id, is_lead)";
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
  teams: () => supabase.from("teams").select(TEAM_COLS).order("name").then(unwrap) as Promise<TeamRow[]>,
  team: (id: string) => supabase.from("teams").select(TEAM_COLS).eq("id", id).single().then(unwrap) as Promise<TeamRow>,
  /** Creates or updates a team, then brings its members in line with lead_ids + member_ids. */
  saveTeam: async (input: TeamInput, id?: string): Promise<string> => {
    const row = {
      brand_id: input.brand_id,
      name: input.name.trim(),
      description: input.description.trim() || null,
      is_active: input.is_active,
    };
    const res = id
      ? await supabase.from("teams").update(row).eq("id", id).select("id").single()
      : await supabase.from("teams").insert(row).select("id").single();
    const teamId = (unwrap(res) as { id: string }).id;
    const want = new Map<string, boolean>();
    for (const m of input.member_ids) want.set(m, false);
    for (const l of input.lead_ids) want.set(l, true);
    const have = id ? ((await api.team(id)).team_members ?? []) : [];
    const drop = have.filter((m) => !want.has(m.profile_id)).map((m) => m.id);
    if (drop.length) unwrap(await supabase.from("team_members").delete().in("id", drop));
    const upsert = [...want].map(([profile_id, is_lead]) => ({ team_id: teamId, profile_id, is_lead }));
    if (upsert.length) unwrap(await supabase.from("team_members").upsert(upsert, { onConflict: "team_id,profile_id" }));
    return teamId;
  },
  deleteTeam: async (id: string) => {
    unwrap(await supabase.from("teams").delete().eq("id", id));
  },
  /** Every team membership (for the users list and a user's page). */
  memberships: () =>
    supabase.from("team_members").select("id, team_id, profile_id, is_lead").then(unwrap) as Promise<TeamMemberRow[]>,
  /** Role ids per person, for "does this lead have the Manager role?". */
  roleHolders: (roleId: string) =>
    supabase
      .from("user_roles")
      .select("profile_id")
      .eq("role_id", roleId)
      .then(unwrap)
      .then((r) => (r as { profile_id: string }[]).map((x) => x.profile_id)),
  grantRole: async (profileIds: string[], roleId: string) => {
    if (profileIds.length)
      unwrap(
        await supabase.from("user_roles").upsert(
          profileIds.map((profile_id) => ({ profile_id, role_id: roleId })),
          { ignoreDuplicates: true },
        ),
      );
  },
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

/** Calls the set-user-password Edge Function (Super Admin only; supabase/functions/set-user-password). */
export async function setUserPassword(profileId: string, password: string) {
  const { error } = await supabase.functions.invoke("set-user-password", {
    body: { profile_id: profileId, password },
  });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
}
