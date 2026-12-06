import { useState } from "react";
import { supabase } from "@/platform/supabase";
import { useAuth, useMe } from "@/platform/auth/session";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/platform/layout/states";
import { TIMEZONES } from "@/lib/timezones";

export default function ProfilePage() {
  const me = useMe();
  const { refresh } = useAuth();
  const [fullName, setFullName] = useState(me.full_name);
  const [displayName, setDisplayName] = useState(me.display_name);
  const [timezone, setTimezone] = useState(me.timezone);
  const toast = useToast();

  const [pw, setPw] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim(), display_name: displayName.trim() || null, timezone })
      .eq("id", me.id);
    if (error) return toast.error(error.message);
    await refresh();
    toast.success("Profile saved.");
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return toast.error("Use at least 10 characters.");
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return toast.error(error.message);
    toast.success("Password changed.");
    setPw("");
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
            <Combobox
              id="tz"
              clearable={false}
              options={TIMEZONES.map((t) => ({ value: t, label: t }))}
              value={timezone}
              onChange={(v) => v && setTimezone(v)}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {me.roles.map((r) => (
              <Badge key={r.key} tone="brand">
                {r.name}
              </Badge>
            ))}
          </div>
          <Button type="submit">Save</Button>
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
        </form>
      </Card>
    </div>
  );
}
