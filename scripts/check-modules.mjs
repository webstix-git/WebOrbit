#!/usr/bin/env node
// Checks every module follows the contract (docs/engineering/modules.md):
//  - src/modules/<id>/module.ts exists with id === folder name
//  - it is listed in src/platform/modules/registry.ts
//  - a migration calls app.register_module('<id>', ...) with EXACTLY the manifest's permissions
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modulesDir = join(root, "src/modules");
const registry = readFileSync(join(root, "src/platform/modules/registry.ts"), "utf8");
const sql = readdirSync(join(root, "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .toSorted()
  .map((f) => readFileSync(join(root, "supabase/migrations", f), "utf8"))
  .join("\n");

const strings = (s) => [...s.matchAll(/["']([a-z][a-z0-9_]*)["']/g)].map((m) => m[1]).toSorted();
const errors = [];

for (const dir of readdirSync(modulesDir)) {
  if (dir.startsWith("_")) continue; // _template
  const file = join(modulesDir, dir, "module.ts");
  if (!existsSync(file)) {
    errors.push(`${dir}: missing module.ts`);
    continue;
  }
  const src = readFileSync(file, "utf8");
  const id = src.match(/\bid:\s*["']([^"']+)["']/)?.[1];
  if (id !== dir) errors.push(`${dir}: manifest id "${id}" must equal the folder name`);
  if (!new RegExp(`from\\s+["']@/modules/${dir}/module["']`).test(registry))
    errors.push(`${dir}: not imported in src/platform/modules/registry.ts`);

  const perms = strings(src.match(/permissions:\s*\[([^\]]*)\]/)?.[1] ?? "");
  // Last register_module call for this id wins (later migrations may change actions).
  const calls = [
    ...sql.matchAll(new RegExp(`app\\.register_module\\(\\s*'${dir}'[\\s\\S]*?array\\[([^\\]]*)\\]`, "g")),
  ];
  if (!calls.length) {
    errors.push(`${dir}: no migration calls app.register_module('${dir}', ...)`);
    continue;
  }
  const dbPerms = strings(calls.at(-1)[1]);
  if (perms.join() !== dbPerms.join())
    errors.push(`${dir}: permissions differ\n    module.ts: ${perms.join(", ")}\n    migration: ${dbPerms.join(", ")}`);
}

if (errors.length) {
  console.error("check:modules failed:\n  " + errors.join("\n  "));
  process.exit(1);
}
console.log("check:modules ok");
