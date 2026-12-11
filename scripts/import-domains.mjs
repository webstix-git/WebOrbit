#!/usr/bin/env node
// Domains and services import from an old-app snapshot (Lovable) into WebOrbit.
// Docs: docs/migration/projects-import.md; rules: docs/migration/lovable-inventory.md §5, p1-data-model.md.
//
//   node scripts/import-domains.mjs --source <snapshot ref>           dry run (rolls back)
//   node scripts/import-domains.mjs --source <snapshot ref> --apply   import
//
// Brings: domains (client = own, else the one client of its contacts, else "Unassigned"), domain contacts, the
// Webstix service catalog (categories, services; duplicate names merged) and client services (old domain_services).
// Not brought: vendor-tool "domains" (is_third_party_tool: they belong to the Vault app), DNS logins, tokens.
// Run import-clients.mjs first. Reads the snapshot with SELECTs only; one transaction; old ids kept; counts only.
// Needs SUPABASE_ACCESS_TOKEN.

import { connect, die, flag, jsonLiteral, reporter, UNASSIGNED_ID, UNASSIGNED_SQL } from "./lib/import-common.mjs";

const { read, write } = connect();
const apply = flag("--apply");

/** Same rule as the Domains screen (src/modules/domains/api.ts cleanDomainName). */
const cleanDomainName = (raw) =>
  String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");
const VALID = /^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$/;
const CYCLE = { one_time: "one_time", monthly: "monthly", annually: "annual", along_with_hosting: "with_hosting" };
const STATUS = {
  active: "active",
  paused: "paused",
  inactive: "paused",
  cancelled: "cancelled",
  canceled: "cancelled",
};

async function main() {
  const t0 = Date.now();
  const [domains, domainContacts, contacts, categories, services, clientServices] = await Promise.all([
    read("select * from domains order by created_at, id"),
    read("select * from domain_contacts order by created_at, id"),
    read("select id, organization_id, lower(trim(email)) as email from contacts"),
    read("select * from service_categories order by sort_order, created_at"),
    read("select * from services order by created_at, id"),
    read("select * from domain_services order by created_at, id"),
  ]);
  const [orgRows, contactRows, domainRows] = await Promise.all([
    write("select id from public.organizations where deleted_at is null"),
    write("select id, organization_id, email from public.contacts where deleted_at is null"),
    write("select id, name, organization_id from public.domains where deleted_at is null"),
  ]);
  const { report, note } = reporter();
  const orgs = new Set(orgRows.map((r) => r.id));
  const contactOrgNew = new Map(contactRows.map((r) => [r.id, r.organization_id]));
  const contactOrgOld = new Map(contacts.map((c) => [c.id, c.organization_id]));
  // Contacts merged by the clients import (same e-mail at one client) -> the contact that was kept.
  const keptByEmail = new Map(contactRows.filter((c) => c.email).map((c) => [`${c.organization_id}|${c.email}`, c.id]));
  const contactId = (id) => {
    if (contactOrgNew.has(id)) return id;
    const old = contacts.find((c) => c.id === id);
    return (old?.email && keptByEmail.get(`${old.organization_id}|${old.email}`)) || null;
  };
  const takenName = new Map(domainRows.map((r) => [r.name, r.id]));

  // --- Domains ---------------------------------------------------------------------------------------------------
  const newDomains = [];
  const domainAlias = new Map(); // old id -> kept id (same name after cleaning)
  for (const d of domains) {
    if (d.is_third_party_tool) {
      note("vendor-tool domains left for the Vault app");
      continue;
    }
    const name = cleanDomainName(d.domain_name);
    if (
      name !==
      String(d.domain_name ?? "")
        .trim()
        .toLowerCase()
    )
      note("domain names cleaned (scheme, www, path)");
    if (!VALID.test(name)) {
      note("domains skipped (not a domain name)");
      continue;
    }
    if (takenName.has(name)) {
      if (takenName.get(name) !== d.id) {
        domainAlias.set(d.id, takenName.get(name));
        note("domains merged (same name after cleaning)");
      }
      continue;
    }
    takenName.set(name, d.id);
    let org = d.organization_id && orgs.has(d.organization_id) ? d.organization_id : null;
    if (d.organization_id && !org) note("domains whose client is missing (Unassigned)");
    if (!org) {
      const viaContacts = [
        ...new Set(
          domainContacts
            .filter((dc) => dc.domain_id === d.id)
            .map((dc) => contactOrgOld.get(dc.contact_id))
            .filter((o) => o && orgs.has(o)),
        ),
      ];
      if (viaContacts.length === 1) {
        org = viaContacts[0];
        note("domains given the client of their contacts");
      } else {
        note("domains under Unassigned (no client)");
      }
    }
    newDomains.push({
      id: d.id,
      organization_id: org,
      name,
      registrar: d.registrar || null,
      expires_on: d.expiry_date,
      dns_provider: d.third_party_dns_hosting ? d.dns_hosting_provider || d.dns_hosting_company || null : null,
      status: d.is_active === false ? "inactive" : "active",
      last_renewed_at: d.last_renewed_at,
      last_checked_at: d.last_expiry_check_at,
      notes: d.notes || null,
      created_at: d.created_at,
    });
  }
  const domainOrg = new Map([
    ...domainRows.map((d) => [d.id, d.organization_id]),
    ...newDomains.map((d) => [d.id, d.organization_id]),
  ]);
  const domainId = (id) => domainAlias.get(id) ?? id;

  // --- Domain contacts (the contact must be at the domain's client) ----------------------------------------------
  const newDomainContacts = [];
  const seenDc = new Set();
  for (const dc of domainContacts) {
    const dom = domainId(dc.domain_id);
    if (!domainOrg.has(dom) && !domainRows.some((r) => r.id === dom)) {
      note("domain contacts skipped (domain not imported)");
      continue;
    }
    const contact = contactId(dc.contact_id);
    if (!contact) {
      note("domain contacts skipped (contact not in WebOrbit)");
      continue;
    }
    const org = domainOrg.get(dom);
    if (org !== contactOrgNew.get(contact)) note("domain contacts kept although the contact is at another client");
    const k = `${dom}|${contact}`;
    if (seenDc.has(k)) continue;
    seenDc.add(k);
    newDomainContacts.push({
      domain_id: dom,
      contact_id: contact,
      role: ["primary", "secondary"].includes(dc.contact_type) ? dc.contact_type : "other",
      created_at: dc.created_at,
    });
  }

  // --- Catalog (Webstix's): one service per name -----------------------------------------------------------------
  const newCategories = categories.map((c) => ({
    id: c.id,
    name: String(c.name).trim(),
    sort_order: c.sort_order ?? 100,
  }));
  const newServices = [];
  const serviceAlias = new Map();
  const byName = new Map();
  for (const s of services) {
    const name = String(s.name ?? "").trim();
    const key = name.toLowerCase();
    if (byName.has(key)) {
      serviceAlias.set(s.id, byName.get(key));
      note("services merged (same name; the billing cycle is per client)");
      continue;
    }
    byName.set(key, s.id);
    newServices.push({
      id: s.id,
      category_id: s.category_id,
      name,
      description: s.description || null,
      default_billing_cycle: CYCLE[s.default_billing_type] ?? "monthly",
      default_price: s.default_price == null ? null : Number(s.default_price),
      is_active: s.is_active !== false,
    });
  }

  // --- Client services (old domain_services): client = the domain's client --------------------------------------
  const newClientServices = [];
  for (const cs of clientServices) {
    const dom = domainId(cs.domain_id);
    if (!domainOrg.has(dom) && !domainRows.some((r) => r.id === dom)) {
      note("client services skipped (domain not imported)");
      continue;
    }
    const cycle = CYCLE[cs.billing_type];
    if (!cycle) note("client services with an unknown billing type (monthly)");
    newClientServices.push({
      id: cs.id,
      domain_id: dom,
      service_id: serviceAlias.get(cs.service_id) ?? cs.service_id,
      billing_cycle: cycle ?? "monthly",
      price: cs.price == null ? null : Math.max(0, Number(cs.price)),
      start_date: cs.start_date,
      end_date: cs.end_date && cs.start_date && cs.end_date < cs.start_date ? null : cs.end_date,
      next_renewal_on: cs.next_renewal_date,
      status: STATUS[cs.status] ?? "active",
      notes: cs.notes || null,
      created_at: cs.created_at,
    });
  }

  // --- Write, in one transaction ---------------------------------------------------------------------------------
  const j = jsonLiteral();
  const sql = `
begin;
${newDomains.some((d) => !d.organization_id) ? UNASSIGNED_SQL : ""}

insert into public.domains (id, organization_id, name, registrar, expires_on, dns_provider, status, last_renewed_at,
  last_checked_at, notes, created_at)
select x.id, coalesce(x.organization_id, ${UNASSIGNED_ID}), x.name, x.registrar, x.expires_on, x.dns_provider, x.status,
  x.last_renewed_at, x.last_checked_at, x.notes, x.created_at
from jsonb_to_recordset(${j(newDomains)}) as x(id uuid, organization_id uuid, name text, registrar text, expires_on date,
  dns_provider text, status text, last_renewed_at timestamptz, last_checked_at timestamptz, notes text,
  created_at timestamptz)
where not exists (select 1 from public.domains d where d.name = x.name and d.deleted_at is null)
on conflict (id) do nothing;

insert into public.domain_contacts (domain_id, contact_id, role, created_by)
select x.domain_id, x.contact_id, x.role, null
from jsonb_to_recordset(${j(newDomainContacts)}) as x(domain_id uuid, contact_id uuid, role text, created_at timestamptz)
where exists (select 1 from public.domains d where d.id = x.domain_id)
  and exists (select 1 from public.contacts c where c.id = x.contact_id)
on conflict do nothing;

insert into public.service_categories (id, brand_id, name, sort_order)
select x.id, 'webstix', x.name, x.sort_order
from jsonb_to_recordset(${j(newCategories)}) as x(id uuid, name text, sort_order int)
where not exists (select 1 from public.service_categories c where c.brand_id = 'webstix' and c.name = x.name)
on conflict (id) do nothing;

insert into public.services (id, brand_id, category_id, name, description, default_billing_cycle, default_price, is_active)
select x.id, 'webstix',
  coalesce((select c.id from public.service_categories c where c.id = x.category_id),
           (select c.id from public.service_categories c join jsonb_to_recordset(${j(newCategories)}) as o(id uuid, name text, sort_order int)
              on o.name = c.name and c.brand_id = 'webstix' where o.id = x.category_id)),
  x.name, x.description, x.default_billing_cycle, x.default_price, x.is_active
from jsonb_to_recordset(${j(newServices)}) as x(id uuid, category_id uuid, name text, description text,
  default_billing_cycle text, default_price numeric, is_active boolean)
where not exists (select 1 from public.services s where s.brand_id = 'webstix' and s.name = x.name)
on conflict (id) do nothing;

insert into public.client_services (id, organization_id, domain_id, service_id, billing_cycle, price, start_date,
  end_date, next_renewal_on, status, notes, created_at)
select x.id, d.organization_id, x.domain_id,
  coalesce((select s.id from public.services s where s.id = x.service_id),
           (select s.id from public.services s join jsonb_to_recordset(${j(newServices)}) as o(id uuid, name text)
              on o.name = s.name and s.brand_id = 'webstix' where o.id = x.service_id)),
  x.billing_cycle, x.price, x.start_date, x.end_date, x.next_renewal_on, x.status, x.notes, x.created_at
from jsonb_to_recordset(${j(newClientServices)}) as x(id uuid, domain_id uuid, service_id uuid, billing_cycle text,
  price numeric, start_date date, end_date date, next_renewal_on date, status text, notes text, created_at timestamptz)
join public.domains d on d.id = x.domain_id
on conflict (id) do nothing;

select
  (select count(*) from public.domains where deleted_at is null)::int as domains,
  (select count(*) from public.domains d join public.organizations o on o.id = d.organization_id
     where d.deleted_at is null and lower(o.name) = 'unassigned')::int as domains_unassigned,
  (select count(*) from public.domains where deleted_at is null and brand_id = 'midwest')::int as domains_midwest,
  (select count(*) from public.domain_contacts)::int as domain_contacts,
  (select count(*) from public.service_categories)::int as service_categories,
  (select count(*) from public.services)::int as services,
  (select count(*) from public.client_services where deleted_at is null)::int as client_services,
  (select count(*) from public.client_services where deleted_at is null and next_renewal_on is not null)::int as with_renewal_date;
${apply ? "commit;" : "rollback;"}`;
  const result = await write(sql);
  console.log(
    `import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"} · domains and services · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("read from the snapshot:", {
    domains: domains.length,
    domain_contacts: domainContacts.length,
    service_categories: categories.length,
    services: services.length,
    client_services: clientServices.length,
  });
  console.log("in WebOrbit after the run:", result[0]);
  console.log("check report:", report);
}

main().catch((e) => die(e.message));
