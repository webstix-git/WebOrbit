import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/platform/auth/session";
import {
  ForgotPasswordPage,
  LandingRedirect,
  LoginPage,
  MfaPage,
  SetPasswordPage,
  ViewAsPage,
  SsoPage,
} from "@/platform/auth/pages";
import { AreaGate, moduleRoutes } from "@/platform/modules/routes";
import { FullPageSpinner } from "@/platform/auth/pages";
import { Launcher } from "@/platform/layout/launcher";
import { ToastProvider } from "@/components/ui/toast";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ErrorBoundary } from "@/platform/layout/error-boundary";

// Each area is its own chunk: customers never download the staff area code.
const AdminShell = lazy(() => import("@/platform/layout/admin-shell").then((m) => ({ default: m.AdminShell })));
const PortalShell = lazy(() => import("@/platform/layout/portal-shell").then((m) => ({ default: m.PortalShell })));

/**
 * Site map (architecture §3):
 *   /                 -> redirect by role
 *   /login, /forgot-password, /reset-password, /set-password, /mfa
 *   /admin/...        -> staff area: launcher + /admin/<module>/...
 *   /portal/...       -> customer area: launcher + /portal/<module>/...
 */
export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AuthProvider>
          <ErrorBoundary full>
            <Suspense fallback={<FullPageSpinner />}>
              <Routes>
                <Route path="/" element={<LandingRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<SetPasswordPage />} />
                <Route path="/set-password" element={<SetPasswordPage invite />} />
                <Route path="/mfa" element={<MfaPage />} />
                <Route path="/view-as" element={<ViewAsPage />} />
                <Route path="/sso" element={<SsoPage />} />
                <Route
                  path="/admin"
                  element={
                    <AreaGate area="admin">
                      <AdminShell />
                    </AreaGate>
                  }
                >
                  <Route index element={<Launcher area="admin" />} />
                  {moduleRoutes("admin")}
                </Route>
                <Route
                  path="/portal"
                  element={
                    <AreaGate area="portal">
                      <PortalShell />
                    </AreaGate>
                  }
                >
                  <Route index element={<Launcher area="portal" />} />
                  {moduleRoutes("portal")}
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
