// Shared platform types. Shapes match the database (supabase/migrations) exactly.

export type BrandId = "webstix" | "midwest";
export type Area = "admin" | "portal";
export type ProfileKind = "staff" | "client";
export type PermissionScope = "own" | "team" | "market" | "all";

/** Result of the `whoami()` RPC: everything the app needs after login. */
export interface Me {
  id: string;
  email: string;
  kind: ProfileKind;
  brand_id: BrandId;
  status: "invited" | "active" | "deactivated";
  full_name: string;
  display_name: string;
  timezone: string;
  is_super_admin: boolean;
  mfa_ok: boolean;
  require_mfa: boolean;
  roles: { key: string; name: string; area: Area }[];
  /** "module.action" -> widest scope held */
  permissions: Record<string, PermissionScope>;
  markets: string[];
  /** Modules switched on for the user's brand */
  modules: string[];
}
