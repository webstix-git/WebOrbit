import { supabase } from "@/platform/supabase";
import { brand, siteUrlFor } from "@/platform/brand/brand";
import type { BrandId } from "@/platform/types";

/**
 * One-click sign-in from the old (Lovable) portal (docs/integrations/lovable-sso.md).
 *   /sso#ticket=<signed ticket>  from the old portal: checked by the Edge Function sso-lovable.
 *   /sso#th=<one-time token>&a=… from the other WebOrbit site, when the person belongs there (as View as does).
 * Everything is in the #fragment, which never reaches a server; the page clears it straight away.
 */
const MESSAGES: Record<string, string> = {
  expired: "This sign-in link has expired. Open the new portal again from the old portal.",
  used: "This sign-in link was already used. Open the new portal again from the old portal.",
  not_set_up: "Your account isn't set up in the new portal yet. Please ask your administrator.",
  deactivated: "This account has been deactivated. Please contact your administrator.",
  not_configured: "Signing in from the old portal isn't switched on yet. Please sign in with your email and password.",
  invalid: "This sign-in link isn't valid. Open the new portal again from the old portal.",
};

async function errorCode(error: unknown): Promise<string> {
  const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
  return typeof body?.error === "string" ? body.error : "invalid";
}

async function signInWith(tokenHash: string): Promise<void> {
  await supabase.auth.signOut({ scope: "local" });
  localStorage.removeItem("weborbit.viewAs");
  const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (error) throw new Error(MESSAGES.expired);
}

/** Signs the person in from the link; returns where to go next (a path here, or the other site's address). */
export async function finishSso(hash: string): Promise<string> {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const th = p.get("th");
  if (th) {
    await signInWith(th);
    return p.get("a") === "portal" ? "/portal" : "/admin";
  }
  const ticket = p.get("ticket");
  if (!ticket) throw new Error(MESSAGES.invalid);
  const { data, error } = await supabase.functions.invoke("sso-lovable", { body: { ticket } });
  if (error) throw new Error(MESSAGES[await errorCode(error)] ?? MESSAGES.invalid);
  const r = data as { token_hash: string; brand_id: BrandId; area: "admin" | "portal" };
  const other = r.brand_id !== brand.id ? siteUrlFor(r.brand_id) : null;
  if (other) return `${other}/sso#${new URLSearchParams({ th: r.token_hash, a: r.area }).toString()}`;
  await signInWith(r.token_hash);
  return `/${r.area}`;
}
