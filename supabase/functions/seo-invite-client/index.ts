// Edge Function: seo-invite-client
// Invites a client contact to the portal and puts them on an SEO order's People, in one step.
// Called from an SEO order's People card. The caller must be able to work on the order (staff with edit on it, or
// staff on its People); the database decides that in seo_client_invite_target(), which also returns only contacts
// of the order's client that have an email and no login yet.
// Deploy: npx supabase functions deploy seo-invite-client --project-ref <ref> --use-api (docs/engineering/deploy.md)
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

interface Body {
  order_id: string;
  contact_id: string;
  redirect_to?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.order_id || !body.contact_id) return json({ error: "order_id and contact_id are required" }, 400);

  // 1. As the caller (RLS and permissions apply): is this allowed, and for whom?
  const caller = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: me } = await caller.auth.getUser();
  if (!me.user) return json({ error: "Sign in first" }, 401);
  const { data: targets, error: targetError } = await caller.rpc("seo_client_invite_target", {
    p_order: body.order_id,
    p_contact: body.contact_id,
  });
  if (targetError) return json({ error: targetError.message }, 400);
  const t = (targets ?? [])[0] as
    | { email: string; full_name: string; brand_id: string; organization_id: string; role_id: string | null }
    | undefined;
  if (!t) return json({ error: "This contact cannot be invited (no email, already has a login, or no access)" }, 403);
  if (!t.role_id) return json({ error: "The client role is missing for this company" }, 500);

  // 2. Invite with the service role (server-side only), then make them a client of that company.
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const invited = await admin.auth.admin.inviteUserByEmail(t.email, {
    data: { full_name: t.full_name },
    redirectTo: body.redirect_to,
  });
  if (invited.error) return json({ error: invited.error.message }, 400);
  const id = invited.data.user.id;
  await admin.auth.admin.updateUserById(id, { app_metadata: { kind: "client", brand_id: t.brand_id } });

  const steps = [
    admin
      .from("profiles")
      .update({
        kind: "client",
        brand_id: t.brand_id,
        organization_id: t.organization_id,
        full_name: t.full_name,
        created_by: me.user.id,
      })
      .eq("id", id),
    admin.from("user_roles").insert({ profile_id: id, role_id: t.role_id, created_by: me.user.id }),
    admin.from("contacts").update({ profile_id: id }).eq("id", body.contact_id),
  ];
  for (const res of await Promise.all(steps)) if (res.error) return json({ error: res.error.message }, 500);

  // They stay "invited" until their first sign-in; People, subscriptions and notifications accept invited people.
  const member = await admin
    .from("seo_order_members")
    .insert({ order_id: body.order_id, profile_id: id, created_by: me.user.id });
  if (member.error) return json({ error: member.error.message }, 500);

  return json({ id });
});
