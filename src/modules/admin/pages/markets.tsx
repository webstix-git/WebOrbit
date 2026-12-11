import { useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { Combobox } from "@/components/ui/combobox";
import { RadioGroup } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { TIMEZONES } from "@/lib/timezones";
import type { BrandId } from "@/platform/types";
import { api, type MarketRow } from "../api";

const BRAND = { webstix: "Webstix", midwest: "Midwest" } as const;
const columns: Column<MarketRow>[] = [
  {
    key: "name",
    header: "Market",
    sortValue: (m) => m.name,
    render: (m) => <span className="font-medium text-ink-900">{m.name}</span>,
  },
  { key: "brand", header: "Company", sortValue: (m) => m.brand_id, render: (m) => BRAND[m.brand_id] },
  { key: "tz", header: "Time zone", sortValue: (m) => m.timezone, render: (m) => m.timezone },
  {
    key: "status",
    header: "Status",
    sortValue: (m) => (m.is_active ? 0 : 1),
    render: (m) => (m.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>),
  },
];
const filters: FilterDef<MarketRow>[] = [
  {
    key: "brand",
    label: "Company",
    options: Object.entries(BRAND).map(([value, label]) => ({ value, label })),
    match: (m, v) => m.brand_id === v,
  },
];

/** Markets are small records, edited in a side panel. */
export default function MarketsPage() {
  const q = useQuery(api.markets, []);
  const [editing, setEditing] = useState<Partial<MarketRow> | null>(null);
  const rows = q.data ?? [];
  return (
    <div>
      <PageHeader
        title="Markets"
        description="Midwest staff can be limited to one or more markets."
        primaryAction={
          <Button
            onClick={() =>
              setEditing({ brand_id: "midwest", country: "US", timezone: "America/Chicago", is_active: true })
            }
          >
            <Plus />
            New market
          </Button>
        }
      />
      <DataTable
        rows={rows}
        columns={[
          ...columns,
          {
            key: "edit",
            header: "",
            align: "right",
            render: (m) => (
              <Button size="sm" variant="ghost" onClick={() => setEditing(m)}>
                Edit
              </Button>
            ),
          },
        ]}
        filters={filters}
        rowKey={(m) => m.id}
        searchText={(m) => m.name}
        searchPlaceholder="Search markets"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No markets yet."
      />
      {editing && (
        <MarketSheet
          market={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void q.reload();
          }}
        />
      )}
    </div>
  );
}

function MarketSheet({
  market,
  onClose,
  onSaved,
}: {
  market: Partial<MarketRow>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [m, setM] = useState(market);
  const toast = useToast();
  async function save() {
    const row = {
      brand_id: m.brand_id,
      name: m.name?.trim(),
      country: m.country,
      timezone: m.timezone,
      is_active: m.is_active,
    };
    const res = m.id
      ? await supabase.from("markets").update(row).eq("id", m.id)
      : await supabase.from("markets").insert(row);
    if (res.error) return toast.error(res.error.message);
    toast.success(m.id ? "Market saved." : "Market added.");
    onSaved();
  }
  return (
    <Sheet
      title={m.id ? "Edit market" : "Add market"}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!m.name}>
            Save
          </Button>
        </>
      }
    >
      <FormField label="Name" htmlFor="mn">
        <Input id="mn" value={m.name ?? ""} onChange={(e) => setM({ ...m, name: e.target.value })} />
      </FormField>
      <FormField label="Company">
        <RadioGroup
          name="mb"
          value={m.brand_id ?? "midwest"}
          onChange={(v: BrandId) => setM({ ...m, brand_id: v })}
          options={[
            { value: "midwest", label: "Midwest" },
            { value: "webstix", label: "Webstix" },
          ]}
        />
      </FormField>
      <FormField label="Time zone" htmlFor="mt">
        <Combobox
          id="mt"
          clearable={false}
          options={TIMEZONES.map((t) => ({ value: t, label: t }))}
          value={m.timezone ?? ""}
          onChange={(v) => v && setM({ ...m, timezone: v })}
        />
      </FormField>
      <Switch checked={m.is_active ?? true} onChange={(on) => setM({ ...m, is_active: on })} label="Active" />
    </Sheet>
  );
}
