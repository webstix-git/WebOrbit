#!/usr/bin/env node
// Old-app passwords for imported logins, so people sign in to WebOrbit with the password they already have.
// Docs: docs/migration/projects-import.md
//
//   node scripts/import-passwords.mjs --source <snapshot ref>            dry run (rolls back)
//   node scripts/import-passwords.mjs --source <snapshot ref> --apply
//
// Supabase keeps passwords only as bcrypt hashes in auth.users; both apps run on Supabase Auth, which checks the
// same hash format, so the hash is copied as is (nobody learns or resets a password). Matched by the kept old id,
// else by e-mail. Never touches a login that has already signed in to WebOrbit (their WebOrbit password stays),
// nor a deactivated one. Hashes are only held in memory for the one write; the script prints counts only.
// Re-run at switch-over, so passwords changed in the old app since the snapshot come across too.

import { connect, die, flag, jsonLiteral } from "./lib/import-common.mjs";

const { read, write } = connect();
const apply = flag("--apply");

async function main() {
  const old = await read(`select id, lower(trim(email)) as email, encrypted_password as h from auth.users
                          where encrypted_password like '$2_$%' and deleted_at is null`);
  const j = jsonLiteral();
  const [res] = await write(`
begin;
create temp table imp_pw on commit drop as
select * from jsonb_to_recordset(${j(old)}) as x(id uuid, email text, h text);
create temp table imp_match on commit drop as
select u.id, coalesce(
         (select p.h from imp_pw p where p.id = u.id),
         (select p.h from imp_pw p where p.email = lower(u.email) limit 1)) as h
from auth.users u
where u.last_sign_in_at is null
  and (u.banned_until is null or u.banned_until < now())
  and u.deleted_at is null;
with upd as (
  update auth.users u set encrypted_password = m.h, updated_at = now()
  from imp_match m
  where m.id = u.id and m.h is not null and u.encrypted_password is distinct from m.h
  returning u.id)
select
  (select count(*) from auth.users)::int as weborbit_logins,
  (select count(*) from upd)::int as passwords_copied,
  (select count(*) from auth.users u where exists (select 1 from imp_pw p where p.h = u.encrypted_password))::int as with_old_password,
  (select count(*) from auth.users where last_sign_in_at is not null)::int as kept_signed_in_already,
  (select count(*) from auth.users where banned_until > now())::int as skipped_deactivated,
  (select count(*) from imp_match where h is null)::int as not_in_old_app;
${apply ? "commit;" : "rollback;"}`).then((r) => (Array.isArray(r) ? r.filter((x) => "passwords_copied" in x) : [r]));
  console.log(`import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"}`);
  console.log("old-app logins with a password:", old.length);
  console.log("WebOrbit:", res);
}

main().catch((e) => die(e.message));
