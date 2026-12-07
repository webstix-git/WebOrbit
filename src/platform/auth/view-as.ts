import { supabase } from "@/platform/supabase";

/**
 * "View as" (Super Admin only): sign in as one staff member to see the app exactly as they do, then come back.
 * The view-as Edge Function checks who may do it and logs every switch. The Super Admin's own session is kept
 * here (this browser only) and restored by Exit.
 */
const KEY = "weborbit.viewAs";

export interface ViewAsState {
  access_token: string;
  refresh_token: string;
  adminName: string;
  name: string;
  returnTo: string;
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

export async function startViewAs(profileId: string, adminName: string, returnTo: string): Promise<void> {
  const { data: current } = await supabase.auth.getSession();
  if (!current.session) throw new Error("Sign in first.");
  const { data, error } = await supabase.functions.invoke("view-as", { body: { profile_id: profileId } });
  if (error) throw new Error(await errorOf(error));
  const { token_hash, name } = data as { token_hash: string; name: string };
  localStorage.setItem(
    KEY,
    JSON.stringify({
      access_token: current.session.access_token,
      refresh_token: current.session.refresh_token,
      adminName,
      name,
      returnTo,
    } satisfies ViewAsState),
  );
  const res = await supabase.auth.verifyOtp({ type: "magiclink", token_hash });
  if (res.error) {
    localStorage.removeItem(KEY);
    await supabase.auth.setSession(current.session);
    throw new Error(res.error.message);
  }
  window.location.assign("/admin");
}

export async function exitViewAs(): Promise<void> {
  const saved = viewingAs();
  await supabase.auth.signOut({ scope: "local" });
  localStorage.removeItem(KEY);
  if (saved) {
    const { error } = await supabase.auth.setSession({
      access_token: saved.access_token,
      refresh_token: saved.refresh_token,
    });
    if (error) {
      window.location.assign("/login");
      return;
    }
  }
  window.location.assign(saved?.returnTo ?? "/admin");
}
