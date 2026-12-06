import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { scopeOf } from "@/platform/permissions/can";
import { useMe } from "@/platform/auth/session";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { api, blankToNull, type OrganizationInput } from "../api";
import { emptyOrganization, OrganizationFields, organizationProblem } from "./org-form";

export default function ClientsPage() {
  const me = useMe();
  const q = useQuery(() => Promise.all([api.organizations(), api.brands(), api.markets()]), []);
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [market, setMarket] = useState("");
  const [review, setReview] = useState(false);
  const [creating, setCreating] = useState(false);
  const [orgs, brands, markets] = q.data ?? [[], [], []];
  const seesBothBrands = me.kind === "staff" && me.brand_id === "webstix";
  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? id;
  const marketName = (id: string | null) => markets.find((m) => m.id === id)?.name;

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return orgs.filter(
      (o) =>
        (!brand || o.brand_id === brand) &&
        (!market || o.market_id === market) &&
        (!review || o.needs_review) &&
        (!s || `${o.name} ${o.city ?? ""} ${o.website ?? ""}`.toLowerCase().includes(s)),
    );
  }, [orgs, search, brand, market, review]);
  const reviewCount = orgs.filter((o) => o.needs_review).length;

  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title="Clients"
        description={`${orgs.length} client${orgs.length === 1 ? "" : "s"}`}
        actions={
          <Can perm="clients.create">
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              New client
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <Input
            className="pl-9"
            placeholder="Search name, city or website"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {seesBothBrands && (
          <Select
            className="w-44"
            aria-label="Company"
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              setMarket("");
            }}
          >
            <option value="">Both companies</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        )}
        <Select className="w-44" aria-label="Market" value={market} onChange={(e) => setMarket(e.target.value)}>
          <option value="">All markets</option>
          {markets
            .filter((m) => !brand || m.brand_id === brand)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </Select>
        {reviewCount > 0 && (
          <Button variant={review ? "dark" : "outline"} onClick={() => setReview(!review)}>
            Needs review ({reviewCount})
          </Button>
        )}
      </div>
      <ErrorNote error={q.error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Client</th>
              {seesBothBrands && <th className="px-4 py-2.5 font-medium">Company</th>}
              <th className="px-4 py-2.5 font-medium">Market</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((o) => (
              <tr key={o.id} className="hover:bg-ink-50/60">
                <td className="px-4 py-2.5">
                  <Link to={o.id} className="font-medium text-ink-900 hover:underline">
                    {o.name}
                  </Link>
                  {o.city && <span className="block text-xs text-ink-500">{o.city}</span>}
                </td>
                {seesBothBrands && <td className="px-4 py-2.5 text-ink-700">{brandName(o.brand_id)}</td>}
                <td className="px-4 py-2.5 text-ink-700">{marketName(o.market_id) ?? "—"}</td>
                <td className="px-4 py-2.5 capitalize text-ink-700">{o.kind}</td>
                <td className="px-4 py-2.5">
                  <span className="flex flex-wrap gap-1">
                    <Badge tone={o.status === "active" ? "green" : "neutral"} className="capitalize">
                      {o.status}
                    </Badge>
                    {o.needs_review && <Badge tone="amber">Needs review</Badge>}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-ink-500">
                  {orgs.length === 0 ? "No clients yet." : "No clients match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      {creating && (
        <NewClientDialog
          initial={emptyOrganization(seesBothBrands ? "webstix" : me.brand_id)}
          brands={seesBothBrands ? brands : brands.filter((b) => b.id === me.brand_id)}
          markets={
            scopeOf(me, "clients.create") === "market" ? markets.filter((m) => me.markets.includes(m.id)) : markets
          }
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}

function NewClientDialog({
  initial,
  brands,
  markets,
  onClose,
}: {
  initial: OrganizationInput;
  brands: Parameters<typeof OrganizationFields>[0]["brands"];
  markets: Parameters<typeof OrganizationFields>[0]["markets"];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    const problem = organizationProblem(value);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const { id } = await api.createOrganization(blankToNull({ ...value, name: value.name.trim() }));
      navigate(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="New client"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            Create client
          </Button>
        </>
      }
    >
      <ErrorNote error={error} />
      <OrganizationFields value={value} onChange={setValue} brands={brands} markets={markets} />
    </Dialog>
  );
}
