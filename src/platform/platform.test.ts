import { describe, expect, it } from "vitest";
import { can, scopeOf } from "./permissions/can";
import { canEnterArea, resolveLanding } from "./auth/landing";
import { readViewAsLink, safeReturn, viewAsLink } from "./auth/view-as";
import { resolveSetting, type SettingRow } from "./settings/resolve";
import { activeNavPath, appNav, launcherTiles } from "./modules/visible";
import { defineModule } from "./modules/define";
import type { Me } from "./types";
import { CalendarRange, House } from "lucide-react";
import { lazy } from "react";

const me = (over: Partial<Me> = {}): Me => ({
  id: "u1",
  email: "a@b.c",
  kind: "staff",
  brand_id: "webstix",
  status: "active",
  full_name: "A B",
  display_name: "A",
  timezone: "UTC",
  is_super_admin: false,
  mfa_ok: true,
  require_mfa: false,
  roles: [],
  markets: [],
  permissions: { "home.view": "own", "admin.view_users": "all" },
  modules: ["home", "admin"],
  ...over,
});

describe("can()", () => {
  it("allows granted permissions on enabled modules", () => expect(can(me(), "admin.view_users")).toBe(true));
  it("refuses permissions not granted", () => expect(can(me(), "admin.manage_users")).toBe(false));
  it("refuses when the module is off for the brand", () =>
    expect(can(me({ modules: ["home"] }), "admin.view_users")).toBe(false));
  it("super admin gets everything on enabled modules", () =>
    expect(can(me({ is_super_admin: true, permissions: {} }), "admin.manage_roles")).toBe(true));
  it("refuses inactive users and missing MFA", () => {
    expect(can(me({ status: "deactivated" }), "home.view")).toBe(false);
    expect(can(me({ mfa_ok: false }), "home.view")).toBe(false);
    expect(can(null, "home.view")).toBe(false);
  });
  it("scopeOf returns the held scope", () => {
    expect(scopeOf(me(), "home.view")).toBe("own");
    expect(scopeOf(me({ is_super_admin: true }), "x.y")).toBe("all");
  });
});

describe("resolveLanding()", () => {
  it("sends signed-out people to login", () =>
    expect(resolveLanding(null, "webstix", false)).toEqual({ kind: "login" }));
  it("staff -> /admin, clients -> /portal", () => {
    expect(resolveLanding(me(), "webstix", true)).toEqual({ kind: "go", area: "admin" });
    expect(resolveLanding(me({ kind: "client" }), "webstix", true)).toEqual({ kind: "go", area: "portal" });
  });
  it("refuses the other brand's site", () =>
    expect(resolveLanding(me({ brand_id: "midwest" }), "webstix", true)).toEqual({
      kind: "refused",
      reason: "wrong-brand",
    }));
  it("a Super Admin may use both sites; View as stays on the site it started from", () => {
    expect(resolveLanding(me({ is_super_admin: true }), "midwest", true)).toEqual({ kind: "go", area: "admin" });
    expect(resolveLanding(me({ brand_id: "midwest" }), "webstix", true, true)).toEqual({ kind: "go", area: "admin" });
    expect(resolveLanding(me({ kind: "client", brand_id: "midwest" }), "webstix", true, true)).toEqual({
      kind: "go",
      area: "portal",
    });
  });
  it("refuses deactivated and not-yet-activated accounts", () => {
    expect(resolveLanding(me({ status: "deactivated" }), "webstix", true)).toMatchObject({ reason: "deactivated" });
    expect(resolveLanding(me({ status: "invited" }), "webstix", true)).toMatchObject({ reason: "not-activated" });
    expect(resolveLanding(null, "webstix", true)).toMatchObject({ reason: "no-profile" });
  });
  it("asks staff for MFA when required", () =>
    expect(resolveLanding(me({ require_mfa: true, mfa_ok: false }), "webstix", true)).toEqual({ kind: "mfa" }));
  it("clients never enter /admin; staff may preview /portal", () => {
    expect(canEnterArea(me({ kind: "client" }), "admin")).toBe(false);
    expect(canEnterArea(me(), "portal")).toBe(true);
  });
});

describe("resolveSetting()", () => {
  const rows: SettingRow[] = [
    { module_id: "m", key: "k", scope_type: "default", brand_id: null, market_id: null, value: "d" },
    { module_id: "m", key: "k", scope_type: "brand", brand_id: "midwest", market_id: null, value: "b" },
    { module_id: "m", key: "k", scope_type: "market", brand_id: null, market_id: "mk1", value: "m" },
  ];
  it("market -> brand -> default -> fallback", () => {
    expect(resolveSetting(rows, "m", "k", { brand: "midwest", market: "mk1" }, "f")).toBe("m");
    expect(resolveSetting(rows, "m", "k", { brand: "midwest", market: "mk2" }, "f")).toBe("b");
    expect(resolveSetting(rows, "m", "k", { brand: "webstix" }, "f")).toBe("d");
    expect(resolveSetting(rows, "m", "other", {}, "f")).toBe("f");
  });
});

describe("modules", () => {
  const Page = lazy(async () => ({ default: () => null }));
  const mod = (id: string, perm: string, extra = {}) =>
    defineModule({
      id,
      name: id,
      description: "",
      icon: House,
      layer: "core",
      sort: 1,
      permissions: ["view"],
      areas: { admin: { permission: perm as `${string}.${string}`, pages: [{ path: "", component: Page }] } },
      ...extra,
    });

  it("defineModule rejects an area permission from another module", () => expect(() => mod("a", "b.view")).toThrow());
  it("defineModule requires manage_settings when settings exist", () =>
    expect(() =>
      mod("a", "a.view", { settings: { x: { type: "text", label: "x", default: "", scope: "default" } } }),
    ).toThrow());
  it("launcher shows only permitted, enabled, non-hidden modules", () => {
    const all = [
      mod("home", "home.view", { hideTile: true }),
      mod("admin", "admin.view"),
      mod("tickets", "tickets.view"),
    ];
    const tiles = launcherTiles(
      all,
      me({
        permissions: { "home.view": "own", "admin.view": "all", "tickets.view": "all" },
        modules: ["home", "admin"],
      }),
      "admin",
    );
    expect(tiles.map((t) => t.id)).toEqual(["admin"]);
  });
  it("app nav: index first, permission-filtered pages, Settings only for managers", () => {
    const tasks = defineModule({
      id: "tasks",
      name: "Tasks",
      description: "",
      icon: House,
      layer: "internal",
      sort: 1,
      permissions: ["view", "manage_settings"],
      areas: {
        admin: {
          permission: "tasks.view",
          pages: [
            { path: "plan", component: Page, nav: { label: "Plan", icon: CalendarRange } },
            { path: "", component: Page, nav: { label: "Tasks" } },
            { path: "new", component: Page },
            { path: "lists", component: Page, permission: "tasks.manage_settings", nav: { label: "Lists" } },
            { path: ":id", component: Page },
          ],
        },
      },
      settings: { x: { type: "text", label: "x", default: "", scope: "default" } },
    });
    const staff = me({ permissions: { "tasks.view": "own" }, modules: ["tasks"] });
    const boss = me({ permissions: { "tasks.view": "all", "tasks.manage_settings": "all" }, modules: ["tasks"] });
    expect(appNav(tasks, staff).map((i) => i.label)).toEqual(["Tasks", "Plan"]);
    expect(appNav(tasks, staff)[0].icon).toBe(House); // falls back to the app icon
    expect(appNav(tasks, boss).map((i) => i.path)).toEqual(["", "plan", "lists", "settings"]);
    const items = appNav(tasks, boss);
    expect(activeNavPath(items, "")).toBe("");
    expect(activeNavPath(items, "8c1f-uuid")).toBe(""); // a detail page keeps the list highlighted
    expect(activeNavPath(items, "plan")).toBe("plan");
    expect(activeNavPath(items, "settings")).toBe("settings");
  });
});

describe("View as links", () => {
  it("round-trips the one-time token, names and return address", () => {
    const link = viewAsLink(
      "https://mw.example",
      { token_hash: "abc", name: "Jo", area: "portal" },
      "Ram",
      "https://crm.example/admin/admin/users/1",
    );
    expect(link.startsWith("https://mw.example/view-as#")).toBe(true);
    expect(readViewAsLink(new URL(link).hash)).toEqual({
      token_hash: "abc",
      name: "Jo",
      area: "portal",
      adminName: "Ram",
      returnTo: "https://crm.example/admin/admin/users/1",
    });
  });
  it("refuses incomplete links", () => {
    expect(readViewAsLink("#n=Jo&a=admin")).toBeNull();
    expect(readViewAsLink("#t=abc&a=root")).toBeNull();
  });
  it("only returns to a path or an http(s) address", () => {
    expect(safeReturn("/admin/x")).toBe("/admin/x");
    expect(safeReturn("https://crm.example/a")).toBe("https://crm.example/a");
    expect(safeReturn("javascript:alert(1)")).toBe("/");
    expect(safeReturn("//evil.example")).toBe("/");
    expect(safeReturn(null)).toBe("/");
  });
});
