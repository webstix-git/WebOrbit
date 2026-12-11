import { supabase } from "@/platform/supabase";
import { brand, siteUrlFor } from "@/platform/brand/brand";
import type { Area, BrandId } from "@/platform/types";

/**
 * "View as" (Super Admin only): sign in as one person (staff or customer) to see the app exactly as they do, then
 * come back. The view-as Edge Function checks who may do it and logs every switch.
 *
 *  - Same site: the Super Admin's own session is kept here (this browser only) and restored by Exit.
 *  - The person belongs to the other brand and that site has an address (VITE_SITE_URL_*): it opens in a new tab on
 *    their site, so the branding is theirs too. The Super Admin's session on this site is never touched; Exit there
 *    signs the viewed person out of that tab and goes back.
 *  - Other brand, no address set: viewed on this site.
 */
const KEY = "weborbit.viewAs";

export interface ViewAsState {
  /** The Super Admin's own session, when it was swapped out in this browser tab's site. */
  access_token?: string;
  refresh_token?: string;
  adminName: string;
  name: string;
  /** Where Exit goes: a path on this site, or a full address on the other site. */
  returnTo: string;
}

interface Ticket {
  token_hash: string;
  name: string;
  area: Area;
}

export function viewingAs(): ViewAsState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ViewAsState) : null;
  } catch {
    return null;
  }
}

async function errorOf(error: unknown): Promise<string> {
  const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
  return body?.error ?? (error instanceof Error ? error.message : String(error));
}

async function ticketFor(profileId: string): Promise<Ticket> {
  const { data, error } = await supabase.functions.invoke("view-as", { body: { profile_id: profileId } });
  if (error) throw new Error(await errorOf(error));
  return data as Ticket;
}

/** Address of the other brand's site when the person must be viewed there, else null (view here). */
export function viewAsSite(targetBrand: BrandId): string | null {
  return targetBrand === brand.id ? null : siteUrlFor(targetBrand);
}

/** The link the other site's /view-as page reads. Everything is in the #fragment, which never reaches a server. */
export function viewAsLink(site: string, t: Ticket, adminName: string, returnTo: string): string {
  const p = new URLSearchParams({ t: t.token_hash, n: t.name, a: t.area, by: adminName, back: returnTo });
  return `${site}/view-as#${p.toString()}`;
}

/** Exit goes here: a path on this site or an http(s) address; anything else (e.g. `javascript:`) becomes "/". */
export function safeReturn(to: string | null): string {
  if (!to) return "/";
  if (to.startsWith("/") && !to.startsWith("//")) return to;
  try {
    const u = new URL(to);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "/";
  } catch {
    return "/";
  }
}

export function readViewAsLink(hash: string): (Ticket & { adminName: string; returnTo: string }) | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const token_hash = p.get("t");
  const area = p.get("a");
  if (!token_hash || (area !== "admin" && area !== "portal")) return null;
  return {
    token_hash,
    area,
    name: p.get("n") || "this person",
    adminName: p.get("by") || "you",
    returnTo: safeReturn(p.get("back")),
  };
}

/**
 * Start viewing as someone. `tab` is a blank tab opened in the click itself (browsers block tabs opened later);
 * it is used when the person is on the other brand's site, and closed otherwise.
 */
export async function startViewAs(
  profileId: string,
  targetBrand: BrandId,
  adminName: string,
  returnTo: string,
  tab: Window | null = null,
): Promise<void> {
  const { data: current } = await supabase.auth.getSession();
  if (!current.session) throw new Error("Sign in first.");
  const site = viewAsSite(targetBrand);
  let ticket: Ticket;
  try {
    ticket = await ticketFor(profileId);
  } catch (e) {
    tab?.close();
    throw e;
  }
  if (site) {
    const link = viewAsLink(site, ticket, adminName, window.location.origin + returnTo);
    if (tab) tab.location.href = link;
    else window.location.assign(link);
    return;
  }
  tab?.close();
  localStorage.setItem(
    KEY,
    JSON.stringify({
      access_token: current.session.access_token,
      refresh_token: current.session.refresh_token,
      adminName,
      name: ticket.name,
      returnTo,
    } satisfies ViewAsState),
  );
  const res = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: ticket.token_hash });
  if (res.error) {
    localStorage.removeItem(KEY);
    await supabase.auth.setSession(current.session);
    throw new Error(res.error.message);
  }
  window.location.assign(`/${ticket.area}`);
}

/** The /view-as page on the person's own site: sign in with the one-time token from the link. */
export async function finishViewAs(hash: string): Promise<string> {
  const link = readViewAsLink(hash);
  if (!link) throw new Error("This View as link is incomplete. Start again from Admin → Users.");
  await supabase.auth.signOut({ scope: "local" });
  localStorage.setItem(
    KEY,
    JSON.stringify({ adminName: link.adminName, name: link.name, returnTo: link.returnTo } satisfies ViewAsState),
  );
  const res = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.token_hash });
  if (res.error) {
    localStorage.removeItem(KEY);
    throw new Error(`${res.error.message}. View as links work once and only for a short time: start again.`);
  }
  return `/${link.area}`;
}

export async function exitViewAs(): Promise<void> {
  const saved = viewingAs();
  await supabase.auth.signOut({ scope: "local" });
  localStorage.removeItem(KEY);
  if (saved?.access_token && saved.refresh_token) {
    const { error } = await supabase.auth.setSession({
      access_token: saved.access_token,
      refresh_token: saved.refresh_token,
    });
    if (error) {
      window.location.assign("/login");
      return;
    }
  }
  window.location.assign(saved ? safeReturn(saved.returnTo) : "/admin");
}
