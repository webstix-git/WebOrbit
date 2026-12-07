import { NavLink, Outlet } from "react-router-dom";
import { Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { ViewAsBanner } from "./view-as-banner";
import { BrandLogo } from "@/platform/brand/logo";
import { useMe } from "@/platform/auth/session";
import { modules } from "@/platform/modules/registry";
import { launcherTiles } from "@/platform/modules/visible";
import { UserMenu } from "./user-menu";

const link = ({ isActive }: { isActive: boolean }) =>
  cn(
    "rounded-md px-3 py-1.5 text-sm",
    isActive ? "bg-brand-50 font-medium text-brand-700" : "text-ink-600 hover:bg-ink-100",
  );

/** Customer area (/portal): light top navigation. Staff see it in preview mode. */
export function PortalShell() {
  const me = useMe();
  const tiles = launcherTiles(modules, me, "portal");
  return (
    <div className="min-h-screen bg-ink-50">
      <ViewAsBanner />
      {me.kind === "staff" && (
        <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-xs font-medium text-amber-900">
          <Eye className="size-3.5" />
          Staff preview of the customer area. Customers see only their own organization.
        </div>
      )}
      <header className="border-b border-t-4 border-ink-200/80 border-t-accent bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <BrandLogo to="/portal" className="h-9 text-lg" />
          <nav className="hidden flex-1 gap-1 md:flex">
            <NavLink to="/portal" end className={link}>
              Home
            </NavLink>
            {tiles.map((m) => (
              <NavLink key={m.id} to={`/portal/${m.id}`} className={link}>
                {m.name}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto">
            <UserMenu area="portal" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
