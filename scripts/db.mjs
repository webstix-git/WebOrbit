#!/usr/bin/env node
// WebOrbit database tool: talks to Supabase over HTTPS (Management API), so it
// works from any machine, cloud session or CI without a direct Postgres connection.
//
//   node scripts/db.mjs status          list applied / pending migrations
//   node scripts/db.mjs push            apply pending migrations (each in its own transaction)
//   node scripts/db.mjs test            run supabase/tests/*.sql (each file rolls itself back)
//   node scripts/db.mjs seed            load supabase/seed.sql (dev only; refuses on prod ref)
//   node scripts/db.mjs sql "<query>"   run one query and print the rows
//
// Needs: SUPABASE_ACCESS_TOKEN (personal access token) and the project ref from
// SUPABASE_PROJECT_REF or supabase/project-ref. Docs: docs/engineering/database.md

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "supabase/migrations");
const testsDir = join(root, "supabase/tests");

const ref =
  process.env.SUPABASE_PROJECT_REF ||
  (existsSync(join(root, "supabase/project-ref"))
    ? readFileSync(join(root, "supabase/project-ref"), "utf8").trim()
    : "");
const token = process.env.SUPABASE_ACCESS_TOKEN || "";
const prodRefs = (process.env.SUPABASE_PROD_REFS || "").split(",").filter(Boolean);

function die(msg) {
  console.error(`db: ${msg}`);
  process.exit(1);
}

if (!ref) die("no project ref. Set SUPABASE_PROJECT_REF or write it to supabase/project-ref");
if (!token) die("SUPABASE_ACCESS_TOKEN is not set");

async function query(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = JSON.parse(text).message ?? text;
    } catch {
      /* keep raw text */
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : [];
}

const quote = (s) => `'${s.replaceAll("'", "''")}'`;
const dollar = (s) => {
  let tag = "m";
  while (s.includes(`$${tag}$`)) tag += "m";
  return `$${tag}$${s}$${tag}$`;
};

async function ensureHistoryTable() {
  // Same table the Supabase CLI uses, so `supabase migration list` agrees with us.
  await query(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key, statements text[], name text);`);
}

function localMigrations() {
  return readdirSync(migrationsDir)
    .filter((f) => /^\d{12,14}_.+\.sql$/.test(f))
    .toSorted()
    .map((f) => {
      const [, version, name] = f.match(/^(\d+)_(.+)\.sql$/);
      return { file: f, version, name, sql: readFileSync(join(migrationsDir, f), "utf8") };
    });
}

async function appliedVersions() {
  await ensureHistoryTable();
  const rows = await query("select version from supabase_migrations.schema_migrations order by version");
  return new Set(rows.map((r) => r.version));
}

async function status() {
  const applied = await appliedVersions();
  for (const m of localMigrations()) console.log(`${applied.has(m.version) ? "applied" : "PENDING"}  ${m.file}`);
}

async function push() {
  const applied = await appliedVersions();
  const pending = localMigrations().filter((m) => !applied.has(m.version));
  if (!pending.length) return console.log("db: nothing to apply");
  for (const m of pending) {
    process.stdout.write(`db: applying ${m.file} ... `);
    try {
      await query(`begin;
${m.sql}
;
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${quote(m.version)}, ${quote(m.name)}, array[${dollar(m.sql)}]);
commit;`);
      console.log("ok");
    } catch (e) {
      console.log("FAILED");
      die(`${m.file}: ${e.message}`);
    }
  }
}

async function test() {
  const files = readdirSync(testsDir)
    .filter((f) => f.endsWith(".sql"))
    .toSorted();
  let failed = 0;
  for (const f of files) {
    try {
      const rows = await query(readFileSync(join(testsDir, f), "utf8"));
      const out = JSON.stringify(rows);
      console.log(`pass  ${f}${out.includes("PASSED") ? "" : "  (no PASSED marker)"}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${f}\n      ${e.message}`);
      // The failing statement aborted the transaction; make sure nothing is left open.
      await query("rollback;").catch(() => {});
    }
  }
  if (failed) die(`${failed} test file(s) failed`);
}

async function seed() {
  if (prodRefs.includes(ref)) die("refusing to seed a production project");
  await query(readFileSync(join(root, "supabase/seed.sql"), "utf8"));
  console.log("db: seed loaded");
}

const [cmd, ...rest] = process.argv.slice(2);
const commands = {
  status,
  push,
  test,
  seed,
  sql: async () => console.table(await query(rest.join(" "))),
};
if (!commands[cmd]) die(`unknown command "${cmd ?? ""}". Use: ${Object.keys(commands).join(", ")}`);
commands[cmd]().catch((e) => die(e.message));
