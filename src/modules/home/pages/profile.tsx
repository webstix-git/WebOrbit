import { useState } from "react";
import { supabase } from "@/platform/supabase";
import { useAuth, useMe } from "@/platform/auth/session";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { ErrorNote, PageHeader } from "@/platform/layout/states";
import { TIMEZONES } from "@/lib/timezones";

export default function ProfilePage() {
  const me = useMe();
  const { refresh } = useAuth();
  const [fullName, setFullName] = useState(me.full_name);
  const [displayName, setDisplayName] = useState(me.display_name);
  const [timezone, setTimezone] = useState(me.timezone);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pw, setPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim(), display_name: displayName.trim() || null, timezone })
      .eq("id", me.id);
    if (error) return setError(error.message);
    await refresh();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return setPwMsg("Use at least 10 characters.");
    const { error } = await supabase.auth.updateUser({ password: pw });
    setPwMsg(error ? error.message : "Password changed.");
    if (!error) setPw("");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="My profile" description={me.email} />
      <Card>
        <CardHeader
          title="Details"
          description={me.kind === "staff" ? "Customers see your display name only, never your email." : undefined}
        />
        <form onSubmit={save} className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fn">Full name</Label>
              <Input id="fn" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dn">Display name</Label>
              <Input id="dn" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tz">Time zone</Label>
            <Select id="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {me.roles.map((r) => (
              <Badge key={r.key} tone="brand">
                {r.name}
              </Badge>
            ))}
          </div>
          <ErrorNote error={error} />
          <Button type="submit">{saved ? "Saved" : "Save"}</Button>
        </form>
      </Card>
      <Card>
        <CardHeader title="Password" />
        <form onSubmit={changePassword} className="flex flex-wrap items-end gap-3 p-5">
          <div className="min-w-56 flex-1 space-y-1.5">
            <Label htmlFor="pw">New password</Label>
            <Input
              id="pw"
              type="password"
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
          </div>
          <Button type="submit" variant="outline">
            Change password
          </Button>
          {pwMsg && <p className="w-full text-sm text-ink-600">{pwMsg}</p>}
        </form>
      </Card>
    </div>
  );
}
