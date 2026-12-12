// Edge Function: sso-lovable
// One-click sign-in from the old (Lovable) portal (docs/integrations/lovable-sso.md). The old portal's own function
// `weborbit-link` signs a ticket (HS256 JWT, 60 s, one use) for the person signed in there; the WebOrbit page /sso
// posts it here. We check it, find the same person in WebOrbit, record the ticket once (sso_logins) and return a
// one-time sign-in token (as view-as does): no email is sent and no password is touched.
// Called without a WebOrbit session, so deploy with --no-verify-jwt. Secret: WEBORBIT_SSO_SECRET (same value in the
// old portal's project). Errors are a code plus a short sentence; they never say whether an email exists.
// Deploy: npx supabase functions deploy sso-lovable --project-ref <ref> --use-api --no-verify-jwt
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (code: string, status = 400) => json({ error: code }, status);

const ISSUER = "lovable-portal";
const AUDIENCE = "weborbit";
const MAX_LIFE = 120; // seconds a ticket may be valid for (the old portal makes 60)
const LEEWAY = 30; // clock difference allowed between the two servers

const b64urlDecode = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

interface Ticket {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  iat?: number;
  exp?: number;
  jti?: string;
}

/** The ticket's claims if the signature is right (constant-time check by WebCrypto), else null. */
async function verify(token: string, secret: string): Promise<Ticket | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 4096) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
    if (header.alg !== "HS256") return null;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      b64urlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return ok ? (JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as Ticket) : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const secret = Deno.env.get("WEBORBIT_SSO_SECRET") ?? "";
  if (secret.length < 32) return fail("not_configured", 503);

  const body = (await req.json().catch(() => null)) as { ticket?: string } | null;
  const t = body?.ticket ? await verify(body.ticket, secret) : null;
  if (!t) return fail("invalid");

  // 1. Who made it, for whom, and is it still fresh?
  const now = Math.floor(Date.now() / 1000);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (t.iss !== ISSUER || t.aud !== AUDIENCE || !t.sub || !uuid.test(t.sub) || !t.email || !t.jti)
    return fail("invalid");
  if (typeof t.iat !== "number" || typeof t.exp !== "number" || t.exp - t.iat > MAX_LIFE || t.iat > now + LEEWAY)
    return fail("invalid");
  if (now > t.exp + LEEWAY) return fail("expired");
  const email = t.email.trim().toLowerCase();

  // 2. The same person in WebOrbit: by id (imported people kept their old id), else by email. Both must agree.
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const cols = "id, email, kind, status, brand_id";
  type P = { id: string; email: string; kind: string; status: string; brand_id: string };
  let { data: p } = await admin.from("profiles").select(cols).eq("id", t.sub).maybeSingle<P>();
  let outcome: "signed_in" | "not_set_up" | "deactivated" | "mismatch" = "signed_in";
  if (p && p.email.toLowerCase() !== email) outcome = "mismatch";
  if (!p) ({ data: p } = await admin.from("profiles").select(cols).ilike("email", email).maybeSingle<P>());
  if (!p) outcome = "not_set_up";
  else if (outcome === "signed_in" && p.status === "deactivated") outcome = "deactivated";

  // 3. Record the ticket once. A second use hits the unique jti and is refused.
  const { error: logError } = await admin.from("sso_logins").insert({
    jti: String(t.jti).slice(0, 100),
    outcome,
    profile_id: p?.id ?? null,
    brand_id: p?.brand_id ?? null,
  });
  if (logError) return fail(logError.code === "23505" ? "used" : "invalid");
  if (outcome === "mismatch") return fail("invalid");
  if (outcome !== "signed_in") return fail(outcome);

  // 4. A one-time WebOrbit sign-in token for that person.
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: p!.email });
  if (link.error) return fail("invalid");
  return json({
    token_hash: link.data.properties.hashed_token,
    brand_id: p!.brand_id,
    area: p!.kind === "staff" ? "admin" : "portal",
  });
});
