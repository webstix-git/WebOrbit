import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import { useToast } from "@/components/ui/toast";
import type { BrandId, ProfileKind } from "@/platform/types";
import { api, inviteUser } from "../api";
import { CheckList, marketsFor, rolesFor } from "./role-pickers";

/** Invite a user (a page: UI standard 4). */
export default function InvitePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const ref = useQuery(() => Promise.all([api.roles(), api.markets()]), []);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [kind, setKind] = useState<ProfileKind>("staff");
  const [brand, setBrand] = useState<BrandId>("webstix");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [marketIds, setMarketIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [roles, markets] = ref.data ?? [[], []];

  async function submit() {
    if (!email.trim()) return toast.error("Enter their email.");
    if (roleIds.length === 0) return toast.error("Choose at least one role.");
    setBusy(true);
    try {
      await inviteUser({
        email: email.trim(),
        full_name: fullName.trim(),
        kind,
        brand_id: brand,
        role_ids: roleIds,
        market_ids: marketIds,
      });
      toast.success(`Invitation sent to ${email.trim()}.`);
      navigate("/admin/admin/users");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <RecordHeader
        backTo="/admin/admin/users"
        backLabel="Users"
        title="Invite user"
        subtitle="They'll get an email with a link to choose a password."
        mode="create"
        saveLabel={busy ? "Sending…" : "Send invitation"}
        busy={busy}
        onCancel={() => navigate("/admin/admin/users")}
        onSave={() => void submit()}
      />
      <Card className="grid gap-5 p-5">
        {ref.error && <p className="text-sm text-brand-700">{ref.error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Email" htmlFor="iv-email">
            <Input id="iv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
          <FormField label="Full name" htmlFor="iv-name">
            <Input id="iv-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </FormField>
          <FormField label="Company">
            <RadioGroup
              name="iv-brand"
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
          </FormField>
          <FormField label="Type">
            <RadioGroup
              name="iv-kind"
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
          </FormField>
        </div>
        <FormField label="Roles">
          <CheckList items={rolesFor(roles, brand, kind)} selected={roleIds} onChange={setRoleIds} />
        </FormField>
        {kind === "staff" && brand === "midwest" && (
          <FormField label="Markets">
            <CheckList items={marketsFor(markets, brand)} selected={marketIds} onChange={setMarketIds} />
          </FormField>
        )}
      </Card>
    </div>
  );
}
