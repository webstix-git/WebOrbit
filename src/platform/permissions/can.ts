import type { Me, PermissionScope } from "@/platform/types";

/** Permission key: "<module>.<action>", e.g. "admin.manage_users". */
export type PermissionKey = `${string}.${string}`;

/**
 * UI-side permission check. Mirrors app.has_perm() in the database, which is the
 * real protection: this only decides what to show.
 */
export function can(me: Me | null, key: PermissionKey): boolean {
  if (!me || me.status !== "active" || !me.mfa_ok) return false;
  const [module] = key.split(".");
  if (!me.modules.includes(module)) return false;
  if (me.is_super_admin) return true;
  return key in me.permissions;
}

/** Widest scope held for a permission, or null. */
export function scopeOf(me: Me | null, key: PermissionKey): PermissionScope | null {
  if (!me) return null;
  if (me.is_super_admin) return "all";
  return me.permissions[key] ?? null;
}
