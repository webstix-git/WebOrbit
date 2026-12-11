import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { comingSoon, modules } from "@/platform/modules/registry";
import type { ModuleManifest } from "@/platform/modules/define";
import { launcherTiles } from "@/platform/modules/visible";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { Area } from "@/platform/types";

/** All apps (architecture §6): a card per app this person may open; apps not switched on yet show as soon. */
export function Launcher({ area }: { area: Area }) {
  const me = useMe();
  const toast = useToast();
  const tiles = launcherTiles(modules, me, area);
  const later =
    area !== "admin"
      ? []
      : comingSoon.filter((m) => !m.hideTile && (m.id !== "admin" || launcherTiles([m], me, area).length));
  const first = me.display_name.split(" ")[0];
  const [hour] = useState(() => new Date().getHours());
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  // Signing in with one app open opens that app; the "All apps" links (state.apps) show this page.
  const asked = (useLocation().state as { apps?: boolean } | null)?.apps;
  if (tiles.length === 1 && !asked) return <Navigate to={`/${area}/${tiles[0].id}`} replace />;
  return (
    <div>
      <h1 className="ui-h1">
        {greet}, {first}
      </h1>
      <p className="mt-1 text-sm text-ink-500">Pick an app to get started.</p>
      {tiles.length + later.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-ink-200 bg-white px-6 py-10 text-center text-sm text-ink-500">
          No apps are switched on for your account yet. An administrator can give you access.
        </p>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {tiles.map((m) => (
            <Link key={m.id} to={`/${area}/${m.id}`} className="ui-card ui-app-card block p-6 text-left transition">
              <AppCard m={m} live />
            </Link>
          ))}
          {later.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => toast.info(`${m.name} is not switched on in this preview yet.`)}
              className="ui-card ui-app-card block p-6 text-left transition"
            >
              <AppCard m={m} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AppCard({ m, live }: { m: ModuleManifest; live?: boolean }) {
  const load = live ? m.launcherInfo : undefined;
  const info = useQuery(async (): Promise<{ badge?: string; note?: string }> => (load ? load() : {}), [load], {
    key: load ? `launcher:${m.id}` : undefined,
  }).data;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "grid size-12 place-items-center rounded-xl [&_svg]:size-5",
            live
              ? "ui-summary-icon bg-brand-600 text-white"
              : "ui-section-icon border border-ink-200 bg-white text-brand-700",
          )}
        >
          <m.icon />
        </span>
        {info?.badge && <span className="ui-gold rounded-full px-2.5 py-0.5 text-xs font-semibold">{info.badge}</span>}
      </div>
      <p className="mt-4 font-display text-lg font-bold text-ink-900">{m.name}</p>
      <p className="mt-2 text-sm text-ink-600">{m.description}</p>
      {info?.note && <p className="mt-2 text-xs text-ink-500">{info.note}</p>}
    </>
  );
}
