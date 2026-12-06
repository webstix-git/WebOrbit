import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Home, Menu, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/platform/brand/logo";
import { useMe } from "@/platform/auth/session";
import { modules, getModule } from "@/platform/modules/registry";
import { launcherTiles } from "@/platform/modules/visible";
import { can } from "@/platform/permissions/can";
import { UserMenu } from "./user-menu";

const link = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition [&_svg]:size-4",
    isActive ? "bg-white/10 font-medium text-white" : "text-ink-300 hover:bg-white/5 hover:text-white",
  );

/** Staff area (/admin): charcoal sidebar with the module list, as in the approved screens. */
export function AdminShell() {
  const me = useMe();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const current = getModule(pathname.split("/")[2] ?? "");
  const tiles = launcherTiles(modules, me, "admin");

  const nav = (
    <nav className="flex flex-col gap-0.5 p-3" onClick={() => setOpen(false)}>
      <NavLink to="/admin" end className={link}>
        <Home />
        Home
      </NavLink>
      {tiles.map((m) => (
        <div key={m.id}>
          <NavLink to={`/admin/${m.id}`} end={current?.id === m.id} className={link}>
            <m.icon />
            {m.name}
          </NavLink>
          {current?.id === m.id && (
            <div className="ml-6 mt-0.5 flex flex-col gap-0.5 border-l border-white/10 pl-2">
              {m.areas
                .admin!.pages.filter(
                  (p) =>
                    p.nav &&
                    p.path !== "" &&
                    (!p.nav.permission || can(me, p.nav.permission)) &&
                    (!p.permission || can(me, p.permission)),
                )
                .map((p) => (
                  <NavLink key={p.path} to={`/admin/${m.id}/${p.path}`} className={link}>
                    {p.nav!.label}
                  </NavLink>
                ))}
              {m.settings && can(me, `${m.id}.manage_settings`) && (
                <NavLink to={`/admin/${m.id}/settings`} className={link}>
                  <Settings />
                  Settings
                </NavLink>
              )}
            </div>
          )}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-ink-50">
      <aside className="hidden w-64 shrink-0 bg-ink-900 lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <div className="flex h-20 items-center px-5">
            <BrandLogo onDark className="h-12 text-lg" />
          </div>
          <div className="flex-1 overflow-y-auto">{nav}</div>
        </div>
      </aside>
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink-950/40"
            onClick={() => setOpen(false)}
          />
          <aside className="relative h-full w-72 overflow-y-auto bg-ink-900">
            <div className="flex h-16 items-center justify-between px-5">
              <BrandLogo onDark className="h-10 text-lg" />
              <button type="button" onClick={() => setOpen(false)} className="text-ink-300" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-ink-200/80 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-md p-1.5 text-ink-600 hover:bg-ink-100 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          <p className="hidden text-sm text-ink-500 lg:block">{current ? current.name : "Home"}</p>
          <UserMenu area="admin" />
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
