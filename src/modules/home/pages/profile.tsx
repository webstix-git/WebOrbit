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
import { PasswordCard } from "./password-card";
import { AvatarCard } from "./avatar-card";

export default function ProfilePage() {
  const me = useMe();
  const { refresh } = useAuth();
  const [fullName, setFullName] = useState(me.full_name);
  const [displayName, setDisplayName] = useState(me.display_name);
  const [timezone, setTimezone] = useState(me.timezone);
  const toast = useToast();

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

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="My profile" description={me.email} />
      <AvatarCard />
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
      <PasswordCard />
    </div>
  );
}
