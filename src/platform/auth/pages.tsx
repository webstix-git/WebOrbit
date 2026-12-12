import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { supabase, supabaseConfigured } from "@/platform/supabase";
import { brand } from "@/platform/brand/brand";
import { viewingAs } from "@/platform/auth/view-as";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { AuthLayout, FormError } from "./auth-layout";
import { useAuth } from "./session";
import { resolveLanding } from "./landing";

const REFUSALS = {
  "wrong-brand": `This account belongs to the other company's site. Please sign in there instead of ${brand.siteHost}.`,
  deactivated: "This account has been deactivated. Please contact your administrator.",
  "not-activated": "This account is not active yet. Please use the link in your invitation email.",
  "no-profile": "We couldn't load your account. Please try again or contact your administrator.",
} as const;

/** "/" : sends each person to the right place (docs/engineering/auth-and-roles.md). */
export function LandingRedirect() {
  const { loading, session, me, recovery, signOut, refresh } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (recovery) return <Navigate to="/reset-password" replace />;
  const landing = resolveLanding(me, brand.id, Boolean(session), Boolean(viewingAs()));
  switch (landing.kind) {
    case "login":
      return <Navigate to="/login" replace />;
    case "mfa":
      return <Navigate to="/mfa" replace />;
    case "go":
      return <Navigate to={`/${landing.area}`} replace />;
    case "refused":
      return (
        <AuthLayout title="Can't open this site">
          <div className="space-y-4">
            <FormError>{REFUSALS[landing.reason]}</FormError>
            {landing.reason === "no-profile" && (
              <Button className="w-full" onClick={() => void refresh()}>
                Try again
              </Button>
            )}
            <Button variant="outline" className="w-full" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </AuthLayout>
      );
  }
}

export function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error)
      setError(error.message === "Invalid login credentials" ? "Email or password is incorrect." : error.message);
    else navigate("/", { replace: true });
  }

  return (
    <AuthLayout title="Sign in" subtitle={`Welcome to ${brand.productName}`}>
      {!supabaseConfigured && (
        <div className="mb-4">
          <FormError>This build has no Supabase settings. See .env.example.</FormError>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs font-medium text-brand-700 hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We'll email you a link to choose a new password.">
      {sent ? (
        <p className="text-sm text-ink-600">If an account exists for {email}, a reset link is on its way.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <FormError>{error}</FormError>
          <Button type="submit" className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <Link to="/login" className="mt-4 block text-center text-xs font-medium text-brand-700 hover:underline">
        Back to sign in
      </Link>
    </AuthLayout>
  );
}

/** Used by both the password-reset link and the invitation link (/set-password). */
export function SetPasswordPage({ invite = false }: { invite?: boolean }) {
  const { session, loading, refresh } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (loading) return <FullPageSpinner />;
  if (!session)
    return (
      <AuthLayout title="Link expired">
        <FormError>This link is invalid or has expired. Ask for a new one.</FormError>
        <Link
          to="/forgot-password"
          className="mt-4 block text-center text-xs font-medium text-brand-700 hover:underline"
        >
          Send a new link
        </Link>
      </AuthLayout>
    );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setError("Use at least 10 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return setError(error.message);
    await refresh();
    navigate("/", { replace: true });
  }

  return (
    <AuthLayout title={invite ? "Welcome! Choose a password" : "Choose a new password"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pw">New password</Label>
          <Input
            id="pw"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw2">Confirm password</Label>
          <Input
            id="pw2"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full">
          Save password
        </Button>
      </form>
    </AuthLayout>
  );
}

/** Staff two-step sign-in (TOTP). Enrol on first use, then verify each sign-in. */
export function MfaPage() {
  const { session, refresh, signOut } = useAuth();
  const navigate = useNavigate();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    void (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return setError(error.message);
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setFactorId(verified.id);
      const enrolled = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `${brand.productName} ${Date.now()}`,
      });
      if (enrolled.error) return setError(enrolled.error.message);
      setFactorId(enrolled.data.id);
      setQr(enrolled.data.totp.qr_code);
    })();
  }, [session]);

  if (!session) return <Navigate to="/login" replace />;

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (error) return setError("That code didn't work. Check the time on your phone and try again.");
    await refresh();
    navigate("/", { replace: true });
  }

  return (
    <AuthLayout
      title="Two-step sign-in"
      subtitle={
        qr
          ? "Scan this with an authenticator app (Google Authenticator, 1Password, Authy), then enter the 6-digit code."
          : "Enter the 6-digit code from your authenticator app."
      }
    >
      {qr && <img src={qr} alt="Authenticator QR code" className="mx-auto mb-4 h-44 w-44" />}
      <form onSubmit={verify} className="space-y-4">
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full" disabled={!factorId}>
          Verify
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => void signOut()}>
          Sign out
        </Button>
      </form>
    </AuthLayout>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50" aria-busy="true">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" />
    </div>
  );
}

let viewAsRun: Promise<string> | null = null;
// Load the code first, then run it: an error thrown by the sign-in itself must not look like a failed download
// (Vite's preload wrapper would report it as one, and main.tsx then reloads the page instead of showing it).
const loadViewAs = () => import("./view-as");
const loadSso = () => import("./sso");

/** "/view-as": a Super Admin's "View as" from the other brand's site lands here with a one-time token. */
export function ViewAsPage() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const hash = window.location.hash;
    window.history.replaceState(null, "", "/view-as");
    // Once per page load (React runs effects twice in development; the token works once).
    viewAsRun ??= loadViewAs().then((m) => m.finishViewAs(hash));
    viewAsRun
      .then((to) => window.location.assign(to))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  if (!error) return <FullPageSpinner />;
  return (
    <AuthLayout title="Couldn't open View as">
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <Button variant="outline" className="w-full" onClick={() => window.location.assign("/")}>
          Go to sign in
        </Button>
      </div>
    </AuthLayout>
  );
}

let ssoRun: Promise<string> | null = null;

/** /sso: one-click sign-in from the old portal (src/platform/auth/sso.ts). */
export function SsoPage() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const hash = window.location.hash;
    window.history.replaceState(null, "", "/sso");
    // Once per page load (React runs effects twice in development; a ticket works once).
    ssoRun ??= loadSso().then((m) => m.finishSso(hash));
    ssoRun
      .then((to) => window.location.assign(to))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  if (!error) return <FullPageSpinner />;
  return (
    <AuthLayout title="Couldn't sign you in">
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <Button className="w-full" onClick={() => window.location.assign("/login")}>
          Sign in with email and password
        </Button>
      </div>
    </AuthLayout>
  );
}
