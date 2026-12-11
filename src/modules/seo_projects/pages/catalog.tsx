import { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeDollarSign, Plus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { allBrands, brandConfig } from "@/platform/brand/brand";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { Input, Segmented } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { api, type Campaign, type Product } from "../api";
import { money } from "../lib/pricing";

const TABS = ["products", "campaigns"] as const;

interface Row extends Product {
  campaign: string;
  priced: number;
  from: number;
}

/** Campaigns and products with their per-market prices (manage_catalog). */
export default function CatalogPage() {
  const me = useMe();
  const toast = useToast();
  const [tab, setTab] = useTabParam(TABS);
  const q = useQuery(async () => {
    const [products, campaigns] = await Promise.all([api.products(), api.campaigns()]);
    return { products, campaigns };
  }, []);
  const [showDeleted, setShowDeleted] = useState(false);
  const [newCampaign, setNewCampaign] = useState({ brand_id: me.brand_id, name: "", description: "" });
  const [busy, setBusy] = useState(false);
  const { products = [], campaigns = [] } = q.data ?? {};
  const brandsShown = [...new Set(campaigns.map((c) => c.brand_id))];

  const rows: Row[] = products
    .filter((p) => (showDeleted ? !!p.deleted_at : !p.deleted_at))
    .map((p) => {
      const on = p.seo_product_prices.filter((x) => x.is_enabled);
      return {
        ...p,
        campaign: campaigns.find((c) => c.id === p.campaign_id)?.name ?? "—",
        priced: on.length,
        from: on.length ? Math.min(...on.map((x) => x.retail)) : 0,
      };
    });

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Product",
      sortValue: (r) => r.name,
      render: (r) => (
        <>
          <Link to={r.id} className="font-medium text-ink-900 hover:underline">
            {r.name}
          </Link>
          {r.subcategory && <span className="block text-xs text-ink-500">Package · {r.subcategory}</span>}
        </>
      ),
    },
    { key: "campaign", header: "Campaign", sortValue: (r) => r.campaign, render: (r) => r.campaign },
    ...(brandsShown.length > 1
      ? [
          {
            key: "brand",
            header: "Company",
            sortValue: (r: Row) => r.brand_id,
            render: (r: Row) => brandConfig(r.brand_id).name,
          },
        ]
      : []),
    {
      key: "billing",
      header: "Billing",
      sortValue: (r) => r.billing_type,
      render: (r) => (r.billing_type === "monthly" ? "Monthly" : "One-time"),
    },
    {
      key: "from",
      header: "Price",
      align: "right",
      sortValue: (r) => r.from,
      render: (r) => (
        <span className="tabular-nums">
          {r.priced ? `from ${money(r.from)}` : "—"}
          <span className="block text-xs text-ink-500">
            {r.priced} market{r.priced === 1 ? "" : "s"}
          </span>
        </span>
      ),
    },
    {
      key: "active",
      header: "Status",
      sortValue: (r) => (r.deleted_at ? 2 : r.is_active ? 0 : 1),
      render: (r) =>
        r.deleted_at ? (
          <Badge tone="red">Deleted</Badge>
        ) : r.is_active ? (
          <Badge tone="green">Active</Badge>
        ) : (
          <Badge>Hidden</Badge>
        ),
    },
  ];
  const filters: FilterDef<Row>[] = [
    {
      key: "campaign",
      label: "Campaign",
      options: campaigns.map((c) => ({
        value: c.id,
        label: brandsShown.length > 1 ? `${c.name} · ${brandConfig(c.brand_id).name}` : c.name,
      })),
      match: (r, v) => r.campaign_id === v,
    },
  ];

  async function saveCampaign(
    c: Partial<Campaign> & { brand_id: string; name: string },
    done: string,
  ): Promise<boolean> {
    if (!c.name.trim()) {
      toast.error("Give the campaign a name.");
      return false;
    }
    setBusy(true);
    try {
      await api.saveCampaign({ ...c, name: c.name.trim() });
      toast.success(done);
      await q.reload();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Campaigns & products"
        description="What reps can put on an estimate, and the price in each market."
        actions={
          <LinkButton variant="outline" to="/admin/seo_projects/pricing">
            <BadgeDollarSign />
            Pricing
          </LinkButton>
        }
        primaryAction={
          tab === "products" && (
            <LinkButton to="new">
              <Plus />
              New product
            </LinkButton>
          )
        }
      />
      <Tabs
        items={[
          { value: "products", label: "Products", count: products.filter((p) => !p.deleted_at).length },
          { value: "campaigns", label: "Campaigns", count: campaigns.length },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "products" ? (
        <DataTable
          rows={rows}
          columns={columns}
          filters={filters}
          rowKey={(r) => r.id}
          rowHref={(r) => r.id}
          searchText={(r) => `${r.name} ${r.subcategory ?? ""} ${r.campaign}`}
          searchPlaceholder="Search products"
          defaultSort={{ key: "campaign", dir: "asc" }}
          loading={q.loading}
          error={q.error}
          emptyText={showDeleted ? "No deleted products." : "No products yet."}
          toolbar={<Switch checked={showDeleted} onChange={setShowDeleted} label="Deleted" />}
        />
      ) : (
        <Card>
          <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-[auto_1fr_2fr_auto] sm:items-end">
            {me.is_super_admin ? (
              <FormField label="Company">
                <Segmented
                  value={newCampaign.brand_id}
                  onChange={(v) => setNewCampaign({ ...newCampaign, brand_id: v })}
                  options={allBrands.map((b) => ({ value: b.id, label: b.name }))}
                />
              </FormField>
            ) : (
              <span />
            )}
            <FormField label="New campaign" htmlFor="camp-name">
              <Input
                id="camp-name"
                value={newCampaign.name}
                onChange={(e) => setNewCampaign({ ...newCampaign, name: e.target.value })}
              />
            </FormField>
            <FormField label="Description" htmlFor="camp-desc">
              <Input
                id="camp-desc"
                value={newCampaign.description}
                onChange={(e) => setNewCampaign({ ...newCampaign, description: e.target.value })}
              />
            </FormField>
            <Button
              disabled={busy}
              onClick={() =>
                void saveCampaign(newCampaign, "Campaign added.").then(
                  (ok) => ok && setNewCampaign({ ...newCampaign, name: "", description: "" }),
                )
              }
            >
              <Plus />
              Add
            </Button>
          </div>
          <ul className="divide-y divide-ink-100">
            {campaigns.map((c) => (
              <CampaignRow
                key={c.id}
                campaign={c}
                busy={busy}
                showBrand={brandsShown.length > 1}
                onSave={saveCampaign}
              />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function CampaignRow({
  campaign,
  busy,
  showBrand,
  onSave,
}: {
  campaign: Campaign;
  busy: boolean;
  showBrand: boolean;
  onSave: (c: Campaign, done: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Campaign | null>(null);
  if (!draft)
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="min-w-0">
          <p className="font-medium text-ink-900">
            {campaign.name} {!campaign.is_active && <Badge>Hidden</Badge>}
          </p>
          <p className="text-sm text-ink-500">
            {showBrand ? `${brandConfig(campaign.brand_id).name} · ` : ""}
            {campaign.description || "No description"}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setDraft({ ...campaign })}>
          Edit
        </Button>
      </li>
    );
  return (
    <li className="grid gap-3 bg-ink-50/60 px-5 py-4 sm:grid-cols-[1fr_2fr_auto_auto] sm:items-end">
      <FormField label="Name" htmlFor={`c-${campaign.id}`}>
        <Input
          id={`c-${campaign.id}`}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </FormField>
      <FormField label="Description" htmlFor={`cd-${campaign.id}`}>
        <Input
          id={`cd-${campaign.id}`}
          value={draft.description ?? ""}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </FormField>
      <Switch
        checked={draft.is_active}
        onChange={(v) => setDraft({ ...draft, is_active: v })}
        label="Offered"
        className="mb-2"
      />
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setDraft(null)}>
          Cancel
        </Button>
        <Button
          disabled={busy}
          onClick={() => void onSave(draft, "Campaign saved.").then((ok) => ok && setDraft(null))}
        >
          Save
        </Button>
      </div>
    </li>
  );
}
