import { Link, Navigate } from "react-router-dom";
import { useMe } from "@/platform/auth/session";
import { modules } from "@/platform/modules/registry";
import { launcherTiles } from "@/platform/modules/visible";
import type { Area } from "@/platform/types";

/** Home screen of app tiles (architecture §6). Shows only modules this person may open. */
export function Launcher({ area }: { area: Area }) {
  const me = useMe();
  const tiles = launcherTiles(modules, me, area);
  const first = me.display_name.split(" ")[0];
  // Only one app: open it instead of a launcher with a single tile.
  if (tiles.length === 1) return <Navigate to={`/${area}/${tiles[0].id}`} replace />;
  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight text-ink-900">Hello, {first}</h1>
      <p className="mt-1 text-sm text-ink-500">Choose an app to get started.</p>
      {tiles.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-ink-200 bg-white px-6 py-10 text-center text-sm text-ink-500">
          No apps are switched on for your account yet. An administrator can give you access.
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-4">
          {tiles.map((m) => (
            <Link
              key={m.id}
              to={`/${area}/${m.id}`}
              className="group flex flex-col items-center gap-3 rounded-xl border border-ink-200/80 bg-white px-3 py-5 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md"
            >
              <span className="flex size-12 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm group-hover:bg-brand-700">
                <m.icon className="size-6" />
              </span>
              <span className="text-sm font-medium text-ink-800">{m.name}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
