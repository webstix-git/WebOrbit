import { useState } from "react";
import { useQuery } from "@/platform/data/use-query";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Segmented } from "@/components/ui/field";
import { ErrorNote } from "@/platform/layout/states";
import type { BrandId, ProfileKind } from "@/platform/types";
import { api, inviteUser } from "../api";
import { CheckList, marketsFor, rolesFor } from "./role-pickers";

export function InviteDialog({ onClose, onInvited }: { onClose: () => void; onInvited: () => void }) {
  const ref = useQuery(() => Promise.all([api.roles(), api.markets()]), []);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [kind, setKind] = useState<ProfileKind>("staff");
  const [brand, setBrand] = useState<BrandId>("webstix");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [marketIds, setMarketIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [roles, markets] = ref.data ?? [[], []];
  const roleOptions = rolesFor(roles, brand, kind);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await inviteUser({
        email: email.trim(),
        full_name: fullName.trim(),
        kind,
        brand_id: brand,
        role_ids: roleIds,
        market_ids: marketIds,
      });
      onInvited();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Invite user"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !email || roleIds.length === 0}>
            {busy ? "Sending…" : "Send invitation"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="iv-email">Email</Label>
          <Input id="iv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iv-name">Full name</Label>
          <Input id="iv-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap gap-4">
        <div className="space-y-1.5">
          <Label>Company</Label>
          <Segmented
            value={brand}
            onChange={(v) => {
              setBrand(v);
              setRoleIds([]);
              setMarketIds([]);
            }}
            options={[
              { value: "webstix", label: "WebStix" },
              { value: "midwest", label: "Midwest" },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Type</Label>
          <Segmented
            value={kind}
            onChange={(v) => {
              setKind(v);
              setRoleIds([]);
            }}
            options={[
              { value: "staff", label: "Staff" },
              { value: "client", label: "Client" },
            ]}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Roles</Label>
        <CheckList items={roleOptions} selected={roleIds} onChange={setRoleIds} />
      </div>
      {kind === "staff" && brand === "midwest" && (
        <div className="space-y-1.5">
          <Label>Markets</Label>
          <CheckList items={marketsFor(markets, brand)} selected={marketIds} onChange={setMarketIds} />
        </div>
      )}
      <p className="text-xs text-ink-500">They'll get an email with a link to choose a password.</p>
      <ErrorNote error={error ?? ref.error} />
    </Dialog>
  );
}
