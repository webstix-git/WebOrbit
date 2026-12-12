import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ChevronLeft, ChevronUp, LayoutGrid, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/platform/brand/logo";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { comingSoon, modules, getModule } from "@/platform/modules/registry";
import { useToast } from "@/components/ui/toast";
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
  // Wide screens: the menu button hides the sidebar for more room (kept for next time).
  const [hidden, setHidden] = useState(() => localStorage.getItem("ui:sidebar-hidden") === "1");
  const [folded, setFolded] = useState(false);
  function toggleMenu() {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setHidden((h) => {
        localStorage.setItem("ui:sidebar-hidden", h ? "0" : "1");
        return !h;
      });
    } else setOpen(true);
  }
  const current = getModule(pathname.split("/")[2] ?? "");
  const toast = useToast();
  const tiles = launcherTiles(modules, me, "admin");
  // Apps not switched on yet show to everyone as "soon" (Admin only to those who may open it).
  const later = comingSoon.filter((m) => !m.hideTile && (m.id !== "admin" || launcherTiles([m], me, "admin").length));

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

  // Inside an app its own search; on All apps the first app that has one.
  const searchApp =
    items && current?.search ? current : !current || current.id === "home" ? tiles.find((t) => t.search) : null;

  // Home: one link per app. Inside an app: that app's own links (the nav changes with the app).
  const nav = (
    <nav className="flex flex-col gap-0.5 p-3" onClick={() => setOpen(false)} aria-label={current?.name ?? "Apps"}>
      {items && current ? (
        <>
          {tiles.length + later.length > 1 && (
            <Link
              to="/admin"
              state={{ apps: true }}
              className="ui-all-apps mb-3 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-ink-300 hover:text-white"
            >
              <ChevronLeft className="size-4" />
              All apps
            </Link>
          )}
          <button
            type="button"
            aria-expanded={!folded}
            onClick={(e) => {
              e.stopPropagation();
              setFolded((f) => !f);
            }}
            className="mb-2 flex w-full items-center gap-2.5 px-3 text-left text-sm font-semibold text-white"
            data-app-title
          >
            <span className="grid size-7 place-items-center rounded-md bg-brand-600 [&_svg]:size-4">
              <current.icon />
            </span>
            <span className="flex-1">{current.name}</span>
            <ChevronUp className={cn("size-3.5 transition-transform", folded && "rotate-180")} />
          </button>
          <NavPill className={cn("flex flex-col gap-0.5", folded && "hidden")}>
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
          <NavLink to="/admin" state={{ apps: true }} end className={link}>
            <LayoutGrid />
            All apps
          </NavLink>
          {tiles.map((m) => (
            <NavLink key={m.id} to={`/admin/${m.id}`} className={link}>
              <m.icon />
              {m.name}
            </NavLink>
          ))}
          {later.map((m) => (
            <button
              key={m.id}
              type="button"
              className={cn(link, "text-left")}
              onClick={() => toast.info(`${m.name} is not switched on in this preview yet.`)}
            >
              <m.icon />
              {m.name}
            </button>
          ))}
        </NavPill>
      )}
    </nav>
  );

  return (
    <div className="ui-canvas flex min-h-screen">
      <aside className={cn("ui-sidebar-wrap hidden shrink-0", !hidden && "lg:block")}>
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
        <header className="ui-topbar sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:flex-nowrap sm:px-4">
          <button
            type="button"
            className="ui-menu-button grid size-10 shrink-0 place-items-center rounded-xl text-ink-700 hover:bg-ink-100"
            onClick={toggleMenu}
            aria-label={hidden ? "Show menu" : "Menu"}
          >
            <Menu className="size-5" />
          </button>
          <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1">
            {searchApp?.search ? (
              <GlobalSearch key={searchApp.id} app={searchApp} />
            ) : (
              <p className="hidden text-sm text-ink-500 lg:block">{current ? current.name : "Home"}</p>
            )}
          </div>
          <div className="ml-auto">
            <UserMenu area="admin" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-(--ui-content-max) flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
