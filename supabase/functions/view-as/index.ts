// Edge Function: view-as
// Lets a Super Admin see the app exactly as one person does (Admin → Users → View as): staff of either brand, or a
// customer (who lands in /portal).
// Returns a one-time sign-in token for that person; no email is sent and no password is touched.
// Every switch is written to view_as_log (and so to the audit log).
// Deploy: npx supabase functions deploy view-as --remote=<ref> --use-api   (docs/engineering/deploy.md)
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

  const body = (await req.json().catch(() => null)) as { profile_id?: string } | null;
  if (!body?.profile_id) return json({ error: "profile_id is required" }, 400);

  // 1. Only a Super Admin, and never as themselves.
  const { data: me } = await caller.auth.getUser();
  if (!me.user) return json({ error: "Sign in first" }, 401);
  const { data: isSuper, error: superError } = await caller.rpc("is_super_admin");
  if (superError) return json({ error: superError.message }, 401);
  if (!isSuper) return json({ error: "Only a Super Admin can view the app as someone else" }, 403);
  if (body.profile_id === me.user.id) return json({ error: "That is you" }, 400);

  // 2. The person: active staff or customer, not a Super Admin.
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: target } = await admin
    .from("profiles")
    .select("id, email, kind, status, brand_id, full_name, display_name")
    .eq("id", body.profile_id)
    .maybeSingle();
  if (!target || target.status !== "active") return json({ error: "View as works for active people only" }, 400);
  const { data: targetRoles } = await admin.from("user_roles").select("roles(key)").eq("profile_id", target.id);
  if ((targetRoles ?? []).some((r) => (r.roles as unknown as { key: string } | null)?.key === "super_admin"))
    return json({ error: "You can't view the app as another Super Admin" }, 400);

  // 3. Staff two-step sign-in would leave this session without access: say so instead of showing an empty app.
  const { data: mfa } = await admin
    .from("module_settings")
    .select("scope_type, brand_id, value")
    .eq("module_id", "admin")
    .eq("key", "require_staff_mfa")
    .in("scope_type", ["default", "brand"]);
  const brandRow = (mfa ?? []).find((m) => m.scope_type === "brand" && m.brand_id === target.brand_id);
  const mfaRequired = (brandRow ?? (mfa ?? []).find((m) => m.scope_type === "default"))?.value === true;
  if (target.kind === "staff" && mfaRequired)
    return json({ error: "View as is not available while two-step sign-in is required for staff" }, 400);

  // 4. A one-time token for that person (no email is sent).
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: target.email });
  if (link.error) return json({ error: link.error.message }, 400);
  await admin.from("view_as_log").insert({
    brand_id: target.brand_id,
    actor_id: me.user.id,
    target_id: target.id,
    created_by: me.user.id,
  });
  return json({
    token_hash: link.data.properties.hashed_token,
    name: target.display_name || target.full_name || "this person",
    brand_id: target.brand_id,
    area: target.kind === "staff" ? "admin" : "portal",
  });
});
