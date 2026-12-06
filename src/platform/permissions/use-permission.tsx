import { useAuth } from "@/platform/auth/session";
import { can, type PermissionKey } from "./can";

export function usePermission(key: PermissionKey): boolean {
  return can(useAuth().me, key);
}

/** Render children only when the user has the permission. UI only; RLS enforces. */
export function Can({
  perm,
  children,
  fallback = null,
}: {
  perm: PermissionKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  return <>{usePermission(perm) ? children : fallback}</>;
}
