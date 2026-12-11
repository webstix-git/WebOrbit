#!/usr/bin/env node
// Profile pictures from the old portal (Lovable) into WebOrbit (migration 202612110005_platform_avatars).
//
//   node scripts/import-avatars.mjs --source <snapshot ref>           dry run (counts only, writes nothing)
//   node scripts/import-avatars.mjs --source <snapshot ref> --apply   copy the pictures
//
// The snapshot's profiles.avatar_url points at the old app's PUBLIC avatars bucket. Each picture is downloaded with
// a plain GET (read-only, no key), checked (image, at most 2 MB), uploaded to WebOrbit's `avatars` bucket at
// <profile id>/<hash>.<ext> and set on the profile. People are matched by id (old ids were kept), else by email.
// People who already have a picture in WebOrbit are skipped (--force replaces). Counts only in the output.
// The service-role key is fetched at run time and kept in memory only. Needs SUPABASE_ACCESS_TOKEN.

import { createHash } from "node:crypto";
import { connect, die, flag, reporter } from "./lib/import-common.mjs";

const { read, write, target } = connect();
const apply = flag("--apply");
const force = flag("--force");
const token = process.env.SUPABASE_ACCESS_TOKEN;
const OLD_URL = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/avatars\/[^?#]+$/;
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const MAX = 2 * 1024 * 1024;

async function main() {
  const old = await read(
    `select id, lower(trim(email)) as email, avatar_url from profiles where avatar_url is not null`,
  );
  const have = await write(`select id, lower(email) as email, avatar_path from public.profiles`);
  const byId = new Map(have.map((p) => [p.id, p]));
  const byEmail = new Map(have.filter((p) => p.email).map((p) => [p.email, p]));
  const { report, note } = reporter();

  let service = null;
  if (apply) {
    const keys = await fetch(`https://api.supabase.com/v1/projects/${target}/api-keys`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    service = keys.find((k) => k.name === "service_role")?.api_key;
    if (!service) die("could not get the service key");
  }

  for (const o of old) {
    note("old people with a picture");
    const p = byId.get(o.id) ?? (o.email ? byEmail.get(o.email) : undefined);
    if (!p) {
      note("skipped: not in WebOrbit");
      continue;
    }
    if (p.avatar_path && !force) {
      note("skipped: already has a picture");
      continue;
    }
    if (!OLD_URL.test(o.avatar_url)) {
      note("skipped: not an old-portal avatar link");
      continue;
    }
    const res = await fetch(o.avatar_url);
    if (!res.ok) {
      note(`skipped: download failed (${res.status})`);
      continue;
    }
    const type = (res.headers.get("content-type") || "").split(";")[0].trim();
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!EXT[type]) {
      note("skipped: not a png/jpeg/gif/webp");
      continue;
    }
    if (bytes.length > MAX) {
      note("skipped: over 2 MB");
      continue;
    }
    const path = `${p.id}/${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${EXT[type]}`;
    if (!apply) {
      note("would copy");
      continue;
    }
    const up = await fetch(`https://${target}.supabase.co/storage/v1/object/avatars/${path}`, {
      method: "POST",
      headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": type, "x-upsert": "true" },
      body: bytes,
    });
    if (!up.ok) {
      note(`failed: upload (${up.status})`);
      continue;
    }
    await write(`update public.profiles set avatar_path = '${path}' where id = '${p.id}'`);
    note("copied");
  }
  console.log(apply ? "applied" : "dry run (nothing written)", report);
}

main().catch((e) => die(e.message));
