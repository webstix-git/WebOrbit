// Edge Function: invite-user
// Invites a staff member or client by email and sets their kind, brand, roles and markets.
// Called from Admin → Users → Invite. The caller must hold admin.manage_users.
// Deploy: npm run fn:deploy -- invite-user   (docs/engineering/deploy.md)
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

interface Body {
  email: string;
  full_name?: string;
  kind: "staff" | "client";
  brand_id: "webstix" | "midwest";
  role_ids: string[];
  market_ids?: string[];
  redirect_to?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // 1. Who is calling? Use their own token so RLS and app.has_perm apply.
  const caller = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.email || !body.kind || !body.brand_id || !Array.isArray(body.role_ids))
    return json({ error: "email, kind, brand_id and role_ids are required" }, 400);

  const { data: allowed, error: permError } = await caller.rpc("can", {
    p_module: "admin",
    p_action: "manage_users",
    p_brand: body.brand_id,
  });
  if (permError) return json({ error: permError.message }, 401);
  if (!allowed) return json({ error: "You don't have permission to invite users" }, 403);

  // 2. Roles must belong to the same brand and area as the person.
  const area = body.kind === "staff" ? "admin" : "portal";
  const { data: roles, error: rolesError } = await caller
    .from("roles")
    .select("id, key, brand_id, area")
    .in("id", body.role_ids);
  if (rolesError) return json({ error: rolesError.message }, 400);
  if (
    !roles?.length ||
    roles.length !== body.role_ids.length ||
    roles.some((r) => r.brand_id !== body.brand_id || r.area !== area)
  )
    return json({ error: "Pick roles for the same company and type as the person" }, 400);
  if (roles.some((r) => r.key === "super_admin")) {
    const { data: isSuper } = await caller.rpc("is_super_admin");
    if (!isSuper) return json({ error: "Only a Super Admin can grant Super Admin" }, 403);
  }

  // 3. Invite with the service role (server-side only).
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: me } = await caller.auth.getUser();
  const invited = await admin.auth.admin.inviteUserByEmail(body.email.trim().toLowerCase(), {
    data: { full_name: body.full_name ?? "" },
    redirectTo: body.redirect_to,
  });
  if (invited.error) return json({ error: invited.error.message }, 400);
  const id = invited.data.user.id;

  await admin.auth.admin.updateUserById(id, { app_metadata: { kind: body.kind, brand_id: body.brand_id } });

  const steps = [
    admin
      .from("profiles")
      .update({
        kind: body.kind,
        brand_id: body.brand_id,
        full_name: body.full_name ?? "",
        created_by: me.user?.id ?? null,
      })
      .eq("id", id),
    admin
      .from("user_roles")
      .insert(body.role_ids.map((role_id) => ({ profile_id: id, role_id, created_by: me.user?.id ?? null }))),
  ];
  if (body.market_ids?.length)
    steps.push(
      admin
        .from("profile_markets")
        .insert(body.market_ids.map((market_id) => ({ profile_id: id, market_id, created_by: me.user?.id ?? null }))),
    );
  for (const res of await Promise.all(steps)) if (res.error) return json({ error: res.error.message }, 500);

  return json({ id });
});
