// Edge Function for the OLD portal (Lovable project): weborbit-link
// Paste this file unchanged as supabase/functions/weborbit-link/index.ts in the Lovable project.
// It signs a one-time ticket for the person who is signed in, and returns the WebOrbit address to open.
// Secrets in the Lovable project: WEBORBIT_SSO_SECRET (the same value as in WebOrbit; at least 32 characters)
// and, optionally, WEBORBIT_URL (default https://app.midwestfamilyportal.com).
// The ticket: HS256 JWT, valid 60 seconds, usable once (WebOrbit stores its jti). It names the person by their id and
// email only. WebOrbit decides what they may see.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const enc = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const secret = Deno.env.get("WEBORBIT_SSO_SECRET") ?? "";
  if (secret.length < 32) return json({ error: "WEBORBIT_SSO_SECRET is not set" }, 500);
  const target = (Deno.env.get("WEBORBIT_URL") ?? "https://app.midwestfamilyportal.com").replace(/\/+$/, "");

  // Who is signed in here? Checked by Supabase from their session, never taken from the request body.
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) return json({ error: "Sign in first" }, 401);

  const now = Math.floor(Date.now() / 1000);
  const header = enc({ alg: "HS256", typ: "JWT" });
  const payload = enc({
    iss: "lovable-portal",
    aud: "weborbit",
    sub: data.user.id,
    email: data.user.email.toLowerCase(),
    iat: now,
    exp: now + 60,
    jti: crypto.randomUUID(),
  });
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${payload}`)));
  return json({ url: `${target}/sso#ticket=${header}.${payload}.${b64url(sig)}` });
});
