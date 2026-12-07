import { useState } from "react";
import { Copy, Dices, Eye, EyeOff, KeyRound } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { setUserPassword } from "../api";

const MIN_LENGTH = 10;
// No look-alike characters (0/O, 1/l/I) so it can be read out or typed from a message.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generate(length = 16) {
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Super Admin only: set a new password for someone else. Shown on a user's record. */
export function SetPasswordCard({ profileId, name }: { profileId: string; name: string }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(password);
    toast.success("Password copied.");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < MIN_LENGTH) return toast.error(`Use at least ${MIN_LENGTH} characters.`);
    const ok = await confirm({
      title: `Set a new password for ${name}?`,
      message: "Their current password stops working. Share the new one with them securely; this is logged.",
      confirmLabel: "Set password",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await setUserPassword(profileId, password);
      toast.success(`New password set for ${name}.`);
      setPassword("");
      setShow(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="set-password">
      <CardHeader
        title="Set password"
        description="Super Admin only. Replaces their password; every change is recorded in the audit log."
        icon={<KeyRound className="size-4" />}
      />
      <form onSubmit={submit} className="space-y-4 p-5">
        <FormField
          label="New password"
          htmlFor="sp"
          hint={`At least ${MIN_LENGTH} characters. Use Generate for a strong one.`}
        >
          <div className="flex gap-2">
            <Input
              id="sp"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="button" variant="outline" onClick={() => setShow((s) => !s)} aria-pressed={show}>
              {show ? <EyeOff /> : <Eye />}
              {show ? "Hide" : "Show"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPassword(generate());
                setShow(true);
              }}
            >
              <Dices />
              Generate
            </Button>
            <Button type="button" variant="outline" onClick={() => void copy()} disabled={!password}>
              <Copy />
              Copy
            </Button>
          </div>
        </FormField>
        <Button type="submit" disabled={busy || !password}>
          Set password
        </Button>
      </form>
    </Card>
  );
}
