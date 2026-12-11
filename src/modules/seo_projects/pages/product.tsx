import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { RotateCcw, Trash2 } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { brandConfig } from "@/platform/brand/brand";
import { RecordHeader, ViewFields, useEditable } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api, type Market, type Product } from "../api";
import { canSeeCost } from "../data";
import { money, type BillingType } from "../lib/pricing";

interface PriceRow {
  market_id: string | null;
  label: string;
  is_enabled: boolean;
  retail: string;
  wholesale: string;
}
interface Draft {
  campaign_id: string;
  name: string;
  subcategory: string;
  description: string;
  details: string;
  billing_type: BillingType;
  default_term_months: string;
  sort_order: string;
  is_active: boolean;
  features: string;
  prices: PriceRow[];
}

/** One product: what it is, its features, and its price in each market (new: /catalog/new). */
export default function ProductPage() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const showCost = canSeeCost(me);
  const q = useQuery(async () => {
    const [product, campaigns, markets, costs] = await Promise.all([
      isNew ? Promise.resolve(null) : api.product(id),
      api.campaigns(),
      api.markets(),
      showCost ? api.costs() : Promise.resolve(new Map<string, number>()),
    ]);
    return { product, campaigns, markets, costs };
  }, [id]);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Draft | null>(null);

  const toDraft = (p: Product | null, campaignId: string): Draft => ({
    campaign_id: p?.campaign_id ?? campaignId,
    name: p?.name ?? "",
    subcategory: p?.subcategory ?? "",
    description: p?.description ?? "",
    details: p?.details ?? "",
    billing_type: p?.billing_type ?? "monthly",
    default_term_months: String(p?.default_term_months ?? 12),
    sort_order: String(p?.sort_order ?? 0),
    is_active: p?.is_active ?? true,
    features: (p?.seo_product_features ?? []).map((f) => f.label).join("\n"),
    prices: priceRows(p, campaignId),
  });
  function priceRows(p: Product | null, campaignId: string): PriceRow[] {
    const brand = q.data!.campaigns.find((c) => c.id === (p?.campaign_id ?? campaignId))?.brand_id;
    const markets: (Market | null)[] = q.data!.markets.filter((m) => m.brand_id === brand && m.is_active);
    return (markets.length ? markets : [null]).map((m) => {
      const pr = p?.seo_product_prices.find((x) => x.market_id === (m?.id ?? null));
      const cost = pr ? q.data!.costs.get(pr.id) : undefined;
      return {
        market_id: m?.id ?? null,
        label: m?.name ?? "All clients",
        is_enabled: pr ? pr.is_enabled : !p, // new product: offered everywhere; existing: unpriced markets start off
        retail: pr ? String(pr.retail) : "",
        wholesale: cost !== undefined ? String(cost) : "",
      };
    });
  }

  const record = q.data ? toDraft(q.data.product, "") : undefined;
  const ed = useEditable(record);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data || !record) return <PageSpinner />;
  const { product, campaigns } = q.data;
  const draft = isNew ? (created ?? toDraft(null, campaigns.length === 1 ? campaigns[0].id : "")) : ed.draft;
  const setDraft = (d: Draft) => (isNew ? setCreated(d) : ed.setDraft(d));
  const editing = isNew || ed.editing;
  const campaignOptions = campaigns.map((c) => ({
    value: c.id,
    label: c.name,
    hint: campaigns.some((x) => x.brand_id !== c.brand_id) ? brandConfig(c.brand_id).name : undefined,
  }));

  async function save() {
    const d = draft!;
    if (!d.campaign_id || !d.name.trim()) return toast.error("Choose a campaign and give the product a name.");
    const bad = d.prices.find((p) => p.is_enabled && !(Number(p.retail) >= 0 && p.retail !== ""));
    if (bad) return toast.error(`Enter a price for ${bad.label}, or turn it off.`);
    setBusy(true);
    try {
      const saved = await api.saveProduct(
        {
          id: isNew ? undefined : id,
          campaign_id: d.campaign_id,
          name: d.name.trim(),
          subcategory: d.subcategory.trim() || null,
          description: d.description,
          details: d.details,
          billing_type: d.billing_type,
          default_term_months: Math.min(60, Math.max(1, Number(d.default_term_months) || 12)),
          sort_order: Number(d.sort_order) || 0,
          is_active: d.is_active,
        },
        d.features.split("\n"),
        d.prices.map((p) => ({
          market_id: p.market_id,
          is_enabled: p.is_enabled,
          retail: Number(p.retail) || 0,
          ...(showCost && p.wholesale !== "" ? { wholesale: Number(p.wholesale) || 0 } : {}),
        })),
      );
      if (isNew) navigate(`/admin/seo_projects/catalog/${saved}`, { replace: true });
      else {
        await q.reload(); // show the saved values, not the old ones, when leaving edit mode
        ed.done();
      }
      toast.success(isNew ? "Product created." : "Product saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleDeleted() {
    if (!product) return;
    const del = !product.deleted_at;
    if (
      del &&
      !(await confirm({
        title: `Delete ${product.name}?`,
        message: "Reps can no longer add it. Existing estimates keep it. You can restore it later.",
        confirmLabel: "Delete",
        tone: "danger",
      }))
    )
      return;
    setBusy(true);
    try {
      await api.setProductDeleted(product.id, del);
      toast.success(del ? "Product deleted." : "Product restored.");
      await q.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const priceTable = (rows: PriceRow[], edit: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px]">
        <thead className="border-b border-ink-100">
          <tr className="text-left text-xs font-medium text-ink-500">
            <th className="px-4 py-2.5">Market</th>
            <th className="px-4 py-2.5">Offered</th>
            <th className="px-4 py-2.5 text-right">Price</th>
            {showCost && <th className="px-4 py-2.5 text-right">Cost</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((p, i) => {
            const patch = (c: Partial<PriceRow>) =>
              setDraft({ ...draft!, prices: draft!.prices.map((x, j) => (j === i ? { ...x, ...c } : x)) });
            return (
              <tr key={p.market_id ?? "all"} className="text-sm text-ink-800">
                <td className="px-4 py-2">{p.label}</td>
                <td className="px-4 py-2">
                  {edit ? (
                    <Switch
                      checked={p.is_enabled}
                      onChange={(v) => patch({ is_enabled: v })}
                      aria-label={`Offered in ${p.label}`}
                    />
                  ) : p.is_enabled ? (
                    "Yes"
                  ) : (
                    <span className="text-ink-400">No</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {edit ? (
                    <Input
                      aria-label={`Price in ${p.label}`}
                      type="number"
                      min={0}
                      step="0.01"
                      className="ml-auto w-28 text-right"
                      value={p.retail}
                      onChange={(e) => patch({ retail: e.target.value })}
                    />
                  ) : p.retail ? (
                    money(Number(p.retail))
                  ) : (
                    "—"
                  )}
                </td>
                {showCost && (
                  <td className="px-4 py-2 text-right text-ink-500 tabular-nums">
                    {edit ? (
                      <Input
                        aria-label={`Cost in ${p.label}`}
                        type="number"
                        min={0}
                        step="0.01"
                        className="ml-auto w-28 text-right"
                        value={p.wholesale}
                        onChange={(e) => patch({ wholesale: e.target.value })}
                      />
                    ) : p.wholesale ? (
                      money(Number(p.wholesale))
                    ) : (
                      "—"
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects/catalog"
        backLabel="Campaigns & products"
        title={isNew ? "New product" : (product?.name ?? "")}
        subtitle={product ? campaigns.find((c) => c.id === product.campaign_id)?.name : undefined}
        badges={
          product?.deleted_at ? (
            <Badge tone="red">Deleted</Badge>
          ) : product && !product.is_active ? (
            <Badge>Hidden</Badge>
          ) : undefined
        }
        mode={isNew ? "create" : ed.editing ? "edit" : "view"}
        busy={busy}
        canEdit={!product?.deleted_at}
        onEdit={ed.start}
        onCancel={isNew ? () => navigate("/admin/seo_projects/catalog") : () => void ed.cancel()}
        onSave={() => void save()}
        saveLabel={isNew ? "Create product" : undefined}
      />
      {editing && draft ? (
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Campaign" htmlFor="p-campaign">
                <Combobox
                  id="p-campaign"
                  value={draft.campaign_id}
                  onChange={(v) => setDraft({ ...draft, campaign_id: v, prices: priceRows(product, v) })}
                  options={campaignOptions}
                  disabled={!isNew}
                />
              </FormField>
              <FormField label="Name" htmlFor="p-name">
                <Input id="p-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FormField>
              <FormField
                label="Package group"
                htmlFor="p-sub"
                hint="Products sharing a group are packages: a rep picks one of them."
              >
                <Input
                  id="p-sub"
                  value={draft.subcategory}
                  onChange={(e) => setDraft({ ...draft, subcategory: e.target.value })}
                />
              </FormField>
              <FormField label="Billing">
                <Segmented
                  value={draft.billing_type}
                  onChange={(v) => setDraft({ ...draft, billing_type: v })}
                  options={[
                    { value: "monthly", label: "Monthly" },
                    { value: "one_time", label: "One-time" },
                  ]}
                />
              </FormField>
              {draft.billing_type === "monthly" && (
                <FormField label="Default months" htmlFor="p-term">
                  <Input
                    id="p-term"
                    type="number"
                    min={1}
                    max={60}
                    value={draft.default_term_months}
                    onChange={(e) => setDraft({ ...draft, default_term_months: e.target.value })}
                  />
                </FormField>
              )}
              <FormField label="Sort order" htmlFor="p-sort" hint="Lower shows first.">
                <Input
                  id="p-sort"
                  type="number"
                  value={draft.sort_order}
                  onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })}
                />
              </FormField>
              <FormField label="Short description" htmlFor="p-desc" className="sm:col-span-2">
                <Input
                  id="p-desc"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </FormField>
              <FormField label="Details (for the proposal)" htmlFor="p-details" className="sm:col-span-2">
                <Textarea
                  id="p-details"
                  value={draft.details}
                  onChange={(e) => setDraft({ ...draft, details: e.target.value })}
                  className="min-h-24"
                />
              </FormField>
              <FormField label="Features" htmlFor="p-features" hint="One per line." className="sm:col-span-2">
                <Textarea
                  id="p-features"
                  value={draft.features}
                  onChange={(e) => setDraft({ ...draft, features: e.target.value })}
                  className="min-h-32"
                />
              </FormField>
              <Switch
                checked={draft.is_active}
                onChange={(v) => setDraft({ ...draft, is_active: v })}
                label="Offered to reps"
              />
            </div>
          </Card>
          {draft.campaign_id && (
            <Card>
              <CardHeader title="Prices" description="Turn a market off to hide the product there." />
              {priceTable(draft.prices, true)}
            </Card>
          )}
        </div>
      ) : (
        product && (
          <div className="space-y-5">
            <Card className="p-5">
              <ViewFields
                items={[
                  { label: "Campaign", value: campaigns.find((c) => c.id === product.campaign_id)?.name },
                  { label: "Package group", value: product.subcategory },
                  {
                    label: "Billing",
                    value:
                      product.billing_type === "monthly"
                        ? `Monthly · ${product.default_term_months} months by default`
                        : "One-time",
                  },
                  { label: "Offered to reps", value: product.is_active ? "Yes" : "No" },
                  { label: "Short description", value: product.description, wide: true },
                  { label: "Details", value: product.details, wide: true },
                  {
                    label: "Features",
                    wide: true,
                    value: product.seo_product_features.length ? (
                      <ul className="list-disc space-y-0.5 pl-5">
                        {product.seo_product_features.map((f) => (
                          <li key={f.id}>{f.label}</li>
                        ))}
                      </ul>
                    ) : null,
                  },
                ]}
              />
            </Card>
            <Card>
              <CardHeader title="Prices" />
              {priceTable(record.prices, false)}
            </Card>
            <div className="flex justify-end">
              <Button variant="outline" disabled={busy} onClick={() => void toggleDeleted()}>
                {product.deleted_at ? <RotateCcw /> : <Trash2 />}
                {product.deleted_at ? "Restore product" : "Delete product"}
              </Button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
