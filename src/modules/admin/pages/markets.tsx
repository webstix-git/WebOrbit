import { useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { TIMEZONES } from "@/lib/timezones";
import type { BrandId } from "@/platform/types";
import { api, type MarketRow } from "../api";

export default function MarketsPage() {
  const q = useQuery(api.markets, []);
  const [editing, setEditing] = useState<Partial<MarketRow> | null>(null);
  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title="Markets"
        description="Midwest staff can be limited to one or more markets."
        actions={
          <Button
            onClick={() =>
              setEditing({ brand_id: "midwest", country: "US", timezone: "America/Chicago", is_active: true })
            }
          >
            <Plus className="size-4" />
            Add market
          </Button>
        }
      />
      <ErrorNote error={q.error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Market</th>
              <th className="px-4 py-2.5 font-medium">Company</th>
              <th className="px-4 py-2.5 font-medium">Time zone</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {q.data?.map((m) => (
              <tr key={m.id} className="cursor-pointer hover:bg-ink-50/60" onClick={() => setEditing(m)}>
                <td className="px-4 py-2.5 font-medium text-ink-900">{m.name}</td>
                <td className="px-4 py-2.5 text-ink-600">{m.brand_id === "webstix" ? "WebStix" : "Midwest"}</td>
                <td className="px-4 py-2.5 text-ink-600">{m.timezone}</td>
                <td className="px-4 py-2.5">
                  {m.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                </td>
              </tr>
            ))}
            {q.data?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                  No markets yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      {editing && (
        <MarketDialog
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

function MarketDialog({
  market,
  onClose,
  onSaved,
}: {
  market: Partial<MarketRow>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [m, setM] = useState(market);
  const [error, setError] = useState<string | null>(null);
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
    if (res.error) setError(res.error.message);
    else onSaved();
  }
  return (
    <Dialog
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
      <div className="space-y-1.5">
        <Label htmlFor="mn">Name</Label>
        <Input id="mn" value={m.name ?? ""} onChange={(e) => setM({ ...m, name: e.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mb">Company</Label>
          <Select id="mb" value={m.brand_id} onChange={(e) => setM({ ...m, brand_id: e.target.value as BrandId })}>
            <option value="midwest">Midwest</option>
            <option value="webstix">WebStix</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mt">Time zone</Label>
          <Select id="mt" value={m.timezone} onChange={(e) => setM({ ...m, timezone: e.target.value })}>
            {TIMEZONES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-700">
        <input
          type="checkbox"
          className="size-4 accent-brand-600"
          checked={m.is_active ?? true}
          onChange={(e) => setM({ ...m, is_active: e.target.checked })}
        />
        Active
      </label>
      <ErrorNote error={error} />
    </Dialog>
  );
}
