// Edge Function: set-user-password
// A Super Admin sets a new password for another account (Admin → Users → user → Set password).
// The password is never stored or logged; each change is written to password_reset_log (and so to the audit log).
// Deploy: npx supabase functions deploy set-user-password --project-ref <ref> --use-api   (docs/engineering/deploy.md)
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const body = (await req.json().catch(() => null)) as { profile_id?: string; password?: string } | null;
  if (!body?.profile_id || !body.password) return json({ error: "profile_id and password are required" }, 400);
  if (body.password.length < 10) return json({ error: "Use at least 10 characters" }, 400);

  // 1. Only a Super Admin, and never for themselves (they use My profile, which checks their current password).
  const { data: me } = await caller.auth.getUser();
  if (!me.user) return json({ error: "Sign in first" }, 401);
  const { data: isSuper, error: superError } = await caller.rpc("is_super_admin");
  if (superError) return json({ error: superError.message }, 401);
  if (!isSuper) return json({ error: "Only a Super Admin can set another person's password" }, 403);
  if (body.profile_id === me.user.id) return json({ error: "Change your own password in My profile" }, 400);

  // 2. The person must exist and have accepted their invitation (invited people choose their own).
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: target } = await admin
    .from("profiles")
    .select("id, brand_id, status")
    .eq("id", body.profile_id)
    .maybeSingle();
  if (!target) return json({ error: "That person was not found" }, 404);
  if (target.status === "invited")
    return json({ error: "They haven't accepted their invitation yet. Resend the invitation instead." }, 400);

  // 3. Set it (server-side only) and log who did it.
  const res = await admin.auth.admin.updateUserById(target.id, { password: body.password });
  if (res.error) return json({ error: res.error.message }, 400);
  const log = await admin
    .from("password_reset_log")
    .insert({ brand_id: target.brand_id, actor_id: me.user.id, target_id: target.id, created_by: me.user.id });
  if (log.error) return json({ error: log.error.message }, 500);
  return json({ ok: true });
});
