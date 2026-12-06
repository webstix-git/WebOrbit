import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { useMe } from "@/platform/auth/session";
import { scopeOf } from "@/platform/permissions/can";
import { usePermission } from "@/platform/permissions/use-permission";
import { NoAccess, PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, blankToNull } from "../api";
import { emptyOrganization, OrganizationFields, organizationProblem } from "./org-form";

/** New client (a page, not a pop-up: UI standard 4). */
export default function NewClientPage() {
  const me = useMe();
  const allowed = usePermission("clients.create");
  const q = useQuery(() => Promise.all([api.brands(), api.markets()]), []);
  if (!allowed) return <NoAccess />;
  if (!q.data) return <PageSpinner />;
  const [brands, markets] = q.data;
  const seesBothBrands = me.kind === "staff" && me.brand_id === "webstix";
  return (
    <NewClientForm
      brands={seesBothBrands ? brands : brands.filter((b) => b.id === me.brand_id)}
      markets={scopeOf(me, "clients.create") === "market" ? markets.filter((m) => me.markets.includes(m.id)) : markets}
      brandId={seesBothBrands ? "webstix" : me.brand_id}
    />
  );
}

function NewClientForm({
  brands,
  markets,
  brandId,
}: {
  brands: Parameters<typeof OrganizationFields>[0]["brands"];
  markets: Parameters<typeof OrganizationFields>[0]["markets"];
  brandId: Parameters<typeof emptyOrganization>[0];
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [value, setValue] = useState(() => emptyOrganization(brandId));
  const [busy, setBusy] = useState(false);
  async function save() {
    const problem = organizationProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const { id } = await api.createOrganization(blankToNull({ ...value, name: value.name.trim() }));
      toast.success(`Client "${value.name.trim()}" created.`);
      navigate(`../${id}`, { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <div className="max-w-4xl">
      <RecordHeader
        backTo=".."
        backLabel="Clients"
        title="New client"
        mode="create"
        saveLabel="Create client"
        busy={busy}
        onCancel={() => navigate("..", { relative: "path" })}
        onSave={() => void save()}
      />
      <Card className="p-5">
        <OrganizationFields value={value} onChange={setValue} brands={brands} markets={markets} />
      </Card>
    </div>
  );
}
