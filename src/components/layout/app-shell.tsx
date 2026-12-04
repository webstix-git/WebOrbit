import { NavLink, Outlet } from "react-router-dom";
import {
  Bell,
  Building2,
  ChevronDown,
  CircleHelp,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  BarChart3,
  Search,
  Settings,
  Users2,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { CURRENT_USER } from "@/data/mock";
import { cn } from "@/lib/utils";

const nav = [
  { label: "Dashboard", icon: LayoutDashboard, to: null },
  { label: "Tasks", icon: ListTodo, to: "/tasks/new" },
  { label: "Projects", icon: FolderKanban, to: null },
  { label: "Clients", icon: Building2, to: null },
  { label: "Team", icon: Users2, to: null },
  { label: "Reports", icon: BarChart3, to: "/reports/weekly" },
];

export function AppShell() {
  return (
    <div className="flex min-h-screen">
      {/* Sidebar – charcoal so the full-colour WSX logo reads correctly */}
      <aside className="hidden w-60 shrink-0 bg-ink-900 text-ink-300 lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
        <div className="px-5 pt-6 pb-5">
          <img src="/wsx-logo.svg" alt="Webstix" className="h-14 w-auto" />
          <div className="mt-4 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">WebOrbit</span>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
          {nav.map(({ label, icon: Icon, to }) =>
            to ? (
              <NavLink
                key={label}
                to={to}
                className={({ isActive }) =>
                  cn(
                    "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive ? "bg-white/[0.07] font-medium text-white" : "hover:bg-white/[0.04] hover:text-white"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-brand-500" />}
                    <Icon className={cn("h-4 w-4", isActive && "text-brand-400")} />
                    {label}
                  </>
                )}
              </NavLink>
            ) : (
              <span
                key={label}
                className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-500"
                title="Coming soon"
              >
                <Icon className="h-4 w-4" />
                {label}
              </span>
            )
          )}
        </nav>

        <div className="border-t border-white/5 p-3">
          <span className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-500">
            <Settings className="h-4 w-4" />
            Settings
          </span>
        </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-ink-200/80 bg-white/90 px-4 backdrop-blur sm:px-6">
          <img src="/wsx-logo.svg" alt="Webstix" className="h-7 w-auto rounded bg-ink-900 p-1 lg:hidden" />
          <div className="relative hidden w-full max-w-sm md:block">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              placeholder="Search tasks, clients, people…"
              className="h-9 w-full rounded-lg border border-ink-200 bg-ink-50 pr-12 pl-9 text-sm placeholder:text-ink-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15"
            />
            <kbd className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-ink-200 bg-white px-1.5 text-[10px] text-ink-500">
              ⌘K
            </kbd>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button className="relative flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" title="Notifications">
              <Bell className="h-4 w-4" />
              <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-brand-600 ring-2 ring-white" />
            </button>
            <button className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" title="Help">
              <CircleHelp className="h-4 w-4" />
            </button>
            <div className="ml-1 flex items-center gap-2 border-l border-ink-200 pl-3">
              <Avatar name={CURRENT_USER.name} size="sm" />
              <div className="hidden text-left leading-tight sm:block">
                <div className="text-xs font-semibold text-ink-900">{CURRENT_USER.name}</div>
                <div className="text-[11px] text-ink-500">{CURRENT_USER.role}</div>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
            </div>
          </div>
        </header>

        {/* Mobile nav */}
        <nav className="flex gap-1 overflow-x-auto border-b border-ink-200/80 bg-white px-4 py-2 lg:hidden">
          {nav
            .filter((n) => n.to)
            .map(({ label, icon: Icon, to }) => (
              <NavLink
                key={label}
                to={to!}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium",
                    isActive ? "bg-brand-50 text-brand-700" : "text-ink-600"
                  )
                }
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </NavLink>
            ))}
        </nav>

        <main className="flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
