import type { Area, BrandId, Me } from "@/platform/types";

export type Landing =
  | { kind: "login" }
  | { kind: "refused"; reason: "wrong-brand" | "deactivated" | "not-activated" | "no-profile" }
  | { kind: "mfa" }
  | { kind: "go"; area: Area };

/**
 * Where a signed-in person belongs on this site. Pure, so it is unit-tested.
 *  - wrong brand's site            -> refused (a Super Admin may use both sites; a Super Admin "viewing as"
 *                                     someone of the other brand stays on this site when that site has no URL)
 *  - deactivated / no profile      -> refused
 *  - staff needing MFA             -> mfa
 *  - staff -> /admin, client -> /portal
 */
export function resolveLanding(
  me: Me | null | undefined,
  site: BrandId,
  signedIn: boolean,
  viewingAs = false,
): Landing {
  if (!signedIn) return { kind: "login" };
  if (!me) return { kind: "refused", reason: "no-profile" };
  if (me.brand_id !== site && !me.is_super_admin && !viewingAs) return { kind: "refused", reason: "wrong-brand" };
  if (me.status === "deactivated") return { kind: "refused", reason: "deactivated" };
  if (me.status !== "active") return { kind: "refused", reason: "not-activated" };
  if (me.kind === "staff" && me.require_mfa && !me.mfa_ok) return { kind: "mfa" };
  return { kind: "go", area: me.kind === "staff" ? "admin" : "portal" };
}

/**
 * May this person open the requested area? Staff may open /portal (preview);
 * clients may never open /admin.
 */
export function canEnterArea(me: Me, area: Area): boolean {
  return area === "portal" || me.kind === "staff";
}
