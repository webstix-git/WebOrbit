#!/usr/bin/env node
// Clients import from an old-app snapshot (Lovable) into WebOrbit: every organization and its contacts.
// Docs: docs/migration/projects-import.md (same rules as the P1 mapping, docs/migration/lovable-inventory.md §4–5).
//
//   node scripts/import-clients.mjs --source <snapshot ref>           dry run (rolls back)
//   node scripts/import-clients.mjs --source <snapshot ref> --apply   import
//
// Reads the snapshot with SELECTs only; writes WebOrbit in one transaction. Old ids are kept, so clients already
// brought in by the projects import are skipped and a re-run adds only what is new. Prints counts only.
// Needs SUPABASE_ACCESS_TOKEN.

import {
  buildClients,
  clientsSql,
  connect,
  die,
  flag,
  jsonLiteral,
  reporter,
  targetState,
} from "./lib/import-common.mjs";

const { read, write } = connect();
const apply = flag("--apply");

async function main() {
  const t0 = Date.now();
  const [orgs, contacts, links] = await Promise.all([
    read("select * from organizations order by created_at, id"),
    read("select * from contacts order by created_at, id"),
    read("select * from contact_organizations order by created_at"),
  ]);
  const state = await targetState(write);
  const { report, note } = reporter();
  const known = new Set(orgs.map((o) => o.id));
  const orphans = contacts.filter((c) => !known.has(c.organization_id));
  if (orphans.length) note("contacts skipped (no client)", orphans.length);
  const linkedToPartner = orgs.filter((o) => o.partner_id).length;
  if (linkedToPartner) note("clients linked to a partner (link kept in the old app only)", linkedToPartner);

  const { newOrgs, newContacts } = buildClients(
    orgs,
    contacts.filter((c) => known.has(c.organization_id)),
    state,
    note,
    links,
  );
  const j = jsonLiteral();
  const sql = `
begin;
${clientsSql(j, newOrgs, newContacts)}
select
  (select count(*) from public.organizations where deleted_at is null)::int as clients,
  (select count(*) from public.organizations where deleted_at is null and brand_id = 'webstix')::int as webstix,
  (select count(*) from public.organizations where deleted_at is null and brand_id = 'midwest')::int as midwest,
  (select count(*) from public.organizations where deleted_at is null and kind = 'partner')::int as partners,
  (select count(*) from public.organizations where deleted_at is null and needs_review)::int as needs_review,
  (select count(*) from public.contacts where deleted_at is null)::int as contacts,
  (select count(*) from public.contacts where deleted_at is null and is_primary)::int as primary_contacts;
${apply ? "commit;" : "rollback;"}`;
  const result = await write(sql);
  console.log(
    `import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"} · clients · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("read from the snapshot:", { clients: orgs.length, contacts: contacts.length });
  console.log("in WebOrbit after the run:", result[0]);
  console.log("check report:", report);
}

main().catch((e) => die(e.message));
