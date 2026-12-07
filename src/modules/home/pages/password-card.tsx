import { useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useMe } from "@/platform/auth/session";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";

const MIN_LENGTH = 10;

/** Codes Supabase returns when a password change needs a stronger sign-in than this session has. */
const NEEDS_REAUTH = new Set(["reauthentication_needed", "insufficient_aal"]);

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  show,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  show: boolean;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-500">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Change my password: current + new + confirm, with a show/hide toggle and an emailed-link fallback. */
export function PasswordCard() {
  const me = useMe();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsEmail, setNeedsEmail] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNeedsEmail(false);
    if (!current) return setError("Enter your current password.");
    if (next.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`);
    if (next !== confirm) return setError("The new passwords don't match.");
    if (next === current) return setError("Choose a password you haven't used here before.");

    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password: next, current_password: current });
    setBusy(false);
    if (err) {
      const code = (err as { code?: string }).code ?? "";
      if (NEEDS_REAUTH.has(code)) {
        setNeedsEmail(true);
        return setError("For your security, confirm this change with an emailed link instead.");
      }
      if (code === "same_password") return setError("Choose a password you haven't used here before.");
      if (/current password/i.test(err.message)) return setError("Your current password is incorrect.");
      return setError(err.message);
    }
    toast.success("Password changed.");
    setCurrent("");
    setNext("");
    setConfirm("");
  }

  async function emailLink() {
    setBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(me.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (err) return setError(err.message);
    toast.success("Reset link sent. Check your email.");
    setNeedsEmail(false);
    setError(null);
  }

  return (
    <Card>
      <CardHeader
        title="Password"
        description="Choose a strong password you don't use anywhere else."
        icon={<KeyRound className="size-4" />}
        action={
          <Button type="button" variant="ghost" size="sm" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? <EyeOff /> : <Eye />}
            {show ? "Hide" : "Show"}
          </Button>
        }
      />
      <form onSubmit={submit} className="space-y-4 p-5" noValidate>
        <PasswordInput
          id="pw-current"
          label="Current password"
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
          show={show}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput
            id="pw-new"
            label="New password"
            autoComplete="new-password"
            value={next}
            onChange={setNext}
            show={show}
            hint={`At least ${MIN_LENGTH} characters.`}
          />
          <PasswordInput
            id="pw-confirm"
            label="Confirm new password"
            autoComplete="new-password"
            value={confirm}
            onChange={setConfirm}
            show={show}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            Change password
          </Button>
          {needsEmail ? (
            <Button type="button" variant="outline" onClick={emailLink} disabled={busy}>
              Email me a reset link
            </Button>
          ) : (
            <button type="button" onClick={emailLink} className="text-xs font-medium text-brand-700 hover:underline">
              Forgot your current password? Email me a reset link
            </button>
          )}
        </div>
      </form>
    </Card>
  );
}
