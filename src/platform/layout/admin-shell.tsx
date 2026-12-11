import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ArrowLeft, Home, Menu, X } from "lucide-react";
import { BrandLogo } from "@/platform/brand/logo";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { modules, getModule } from "@/platform/modules/registry";
import { activeNavPath, appNav, launcherTiles } from "@/platform/modules/visible";
import { GlobalSearch } from "./global-search";
import { NavPill } from "./nav-pill";
import { UserMenu } from "./user-menu";
import { ViewAsBanner } from "./view-as-banner";

// Look comes from the ui-nav-link class (src/index.css, brand theme files); NavLink/Link set aria-current.
const link = "ui-nav-link flex items-center gap-2.5 transition [&_svg]:size-4";

/** Staff area (/admin): charcoal sidebar with the module list, as in the approved screens. */
export function AdminShell() {
  const me = useMe();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const current = getModule(pathname.split("/")[2] ?? "");
  const tiles = launcherTiles(modules, me, "admin");

  const items = current && current.id !== "home" && tiles.some((t) => t.id === current.id) ? appNav(current, me) : null;
  const active = items ? activeNavPath(items, pathname.split("/").slice(3).join("/")) : null;
  // Menu counts refresh on each page change (cached, so the menu never waits for them).
  const countsFor = items ? current?.navCounts : undefined;
  const counts = useQuery(
    async (): Promise<Record<string, number>> => (countsFor ? countsFor() : {}),
    [countsFor, pathname],
    {
      key: countsFor ? `navcounts:${me.id}:${current?.id}` : undefined,
    },
  ).data;

  // Home: one link per app. Inside an app: that app's own links (the nav changes with the app).
  const nav = (
    <nav className="flex flex-col gap-0.5 p-3" onClick={() => setOpen(false)} aria-label={current?.name ?? "Apps"}>
      {items && current ? (
        <>
          {tiles.length > 1 && (
            <Link
              to="/admin"
              className="mb-2 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-ink-400 hover:text-white"
            >
              <ArrowLeft className="size-3.5" />
              All apps
            </Link>
          )}
          <div className="mb-2 flex items-center gap-2.5 px-3 text-sm font-semibold text-white" data-app-title>
            <span className="grid size-7 place-items-center rounded-md bg-brand-600 [&_svg]:size-4">
              <current.icon />
            </span>
            {current.name}
          </div>
          <NavPill className="flex flex-col gap-0.5">
            {items.map((i) => (
              <Link
                key={i.path}
                to={i.path ? `/admin/${current.id}/${i.path}` : `/admin/${current.id}`}
                aria-current={active === i.path ? "page" : undefined}
                className={link}
              >
                <i.icon />
                {i.label}
                {!!counts?.[i.path] && (
                  <span className="ui-nav-count" aria-label={`${counts[i.path]} need you`}>
                    {counts[i.path]}
                  </span>
                )}
              </Link>
            ))}
          </NavPill>
        </>
      ) : (
        <NavPill className="flex flex-col gap-0.5">
          <NavLink to="/admin" end className={link}>
            <Home />
            Home
          </NavLink>
          {tiles.map((m) => (
            <NavLink key={m.id} to={`/admin/${m.id}`} className={link}>
              <m.icon />
              {m.name}
            </NavLink>
          ))}
        </NavPill>
      )}
    </nav>
  );

  return (
    <div className="ui-canvas flex min-h-screen">
      <aside className="ui-sidebar-wrap hidden shrink-0 lg:block">
        <div className="ui-sidebar sticky flex flex-col overflow-hidden">
          <div className="flex h-20 items-center px-5">
            <BrandLogo to="/admin" onDark className="h-12 text-lg" />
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
          <aside className="ui-drawer relative h-full w-72 overflow-y-auto">
            <div className="flex h-16 items-center justify-between px-5">
              <BrandLogo to="/admin" onNavigate={() => setOpen(false)} onDark className="h-10 text-lg" />
              <button type="button" onClick={() => setOpen(false)} className="text-ink-300" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <ViewAsBanner />
        <header className="ui-topbar sticky top-0 z-20 flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            className="rounded-md p-1.5 text-ink-600 hover:bg-ink-100 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          {items && current?.search ? (
            <div className="mx-3 flex flex-1 justify-center lg:mx-0 lg:justify-start">
              <GlobalSearch key={current.id} app={current} />
            </div>
          ) : (
            <p className="hidden text-sm text-ink-500 lg:block">{current ? current.name : "Home"}</p>
          )}
          <UserMenu area="admin" />
        </header>
        <main className="mx-auto w-full max-w-(--ui-content-max) flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
