import { Suspense } from "react";
import { ErrorBoundary } from "@/platform/layout/error-boundary";
import { Navigate, Outlet, Route } from "react-router-dom";
import { useAuth } from "@/platform/auth/session";
import { canEnterArea, resolveLanding } from "@/platform/auth/landing";
import { brand } from "@/platform/brand/brand";
import { viewingAs } from "@/platform/auth/view-as";
import { can, type PermissionKey } from "@/platform/permissions/can";
import { FullPageSpinner } from "@/platform/auth/pages";
import { NoAccess, PageSpinner } from "@/platform/layout/states";
import { ModuleSettingsPage } from "@/platform/settings/settings-page";
import type { Area } from "@/platform/types";
import type { ModuleManifest } from "./define";
import { modules } from "./registry";

/** Lets a signed-in, active person into /admin or /portal; everyone else goes back to "/". */
export function AreaGate({ area, children }: { area: Area; children: React.ReactNode }) {
  const { loading, session, me } = useAuth();
  if (loading) return <FullPageSpinner />;
  const landing = resolveLanding(me, brand.id, Boolean(session), Boolean(viewingAs()));
  if (landing.kind !== "go" || !me) return <Navigate to="/" replace />;
  if (!canEnterArea(me, area)) return <Navigate to="/portal" replace />;
  return <>{children}</>;
}

function ModuleGate({ module, area }: { module: ModuleManifest; area: Area }) {
  const { me } = useAuth();
  if (!can(me, module.areas[area]!.permission)) return <NoAccess />;
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageSpinner />}>
        <Outlet />
      </Suspense>
    </ErrorBoundary>
  );
}

function PageGate({ perm, children }: { perm?: PermissionKey; children: React.ReactNode }) {
  const { me } = useAuth();
  if (perm && !can(me, perm)) return <NoAccess />;
  return <>{children}</>;
}

/** <Route> elements for every module that has pages in this area. */
export function moduleRoutes(area: Area) {
  return modules
    .filter((m) => m.areas[area])
    .map((m) => {
      const a = m.areas[area]!;
      return (
        <Route key={m.id} path={m.id} element={<ModuleGate module={m} area={area} />}>
          {a.pages.map((p) => {
            const el = (
              <PageGate perm={p.permission}>
                <p.component />
              </PageGate>
            );
            return p.path === "" ? (
              <Route key="index" index element={el} />
            ) : (
              <Route key={p.path} path={p.path} element={el} />
            );
          })}
          {area === "admin" && m.settings && (
            <Route
              path="settings"
              element={
                <PageGate perm={`${m.id}.manage_settings`}>
                  <ModuleSettingsPage module={m} />
                </PageGate>
              }
            />
          )}
          <Route path="*" element={<Navigate to={`/${area}/${m.id}`} replace />} />
        </Route>
      );
    });
}
