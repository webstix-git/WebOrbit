import { useMemo, useState } from "react";
import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import type { ModuleManifest, SettingDef } from "@/platform/modules/define";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { resolveSetting, type SettingRow } from "./resolve";

type Row = SettingRow & { id: string };
type Level = {
  scope_type: "default" | "brand" | "market";
  brand_id: string | null;
  market_id: string | null;
  label: string;
};

const RANK = { default: 0, brand: 1, market: 2 } as const;

/**
 * Auto-built Settings tab for any module that declares `settings` in its manifest.
 * Route: /admin/<module>/settings (needs <module>.manage_settings).
 */
export function ModuleSettingsPage({ module }: { module: ModuleManifest }) {
  const defs = Object.entries(module.settings ?? {});
  const needsMarkets = defs.some(([, d]) => d.scope === "market");

  const q = useQuery(async () => {
    const [rows, brands, markets] = await Promise.all([
      supabase
        .from("module_settings")
        .select("id, module_id, key, scope_type, brand_id, market_id, value")
        .eq("module_id", module.id)
        .then(unwrap),
      supabase.from("brands").select("id, name").order("id").then(unwrap),
      needsMarkets
        ? supabase.from("markets").select("id, name, brand_id").order("name").then(unwrap)
        : Promise.resolve([]),
    ]);
    return {
      rows: rows as Row[],
      brands: brands as { id: string; name: string }[],
      markets: markets as { id: string; name: string; brand_id: string }[],
    };
  }, [module.id]);

  const levels: Level[] = useMemo(() => {
    if (!q.data) return [];
    return [
      { scope_type: "default", brand_id: null, market_id: null, label: "Default (all)" },
      ...q.data.brands.map((b) => ({ scope_type: "brand" as const, brand_id: b.id, market_id: null, label: b.name })),
      ...q.data.markets.map((m) => ({
        scope_type: "market" as const,
        brand_id: m.brand_id,
        market_id: m.id,
        label: `Market: ${m.name}`,
      })),
    ];
  }, [q.data]);
  const [levelIdx, setLevelIdx] = useState(0);
  const level = levels[levelIdx];

  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={`${module.name} settings`}
        description="Values are looked up market first, then company, then default."
      />
      <ErrorNote error={q.error} />
      {level && (
        <Card>
          <CardHeader
            title="Settings for"
            action={
              <Select value={levelIdx} onChange={(e) => setLevelIdx(Number(e.target.value))} className="w-56">
                {levels.map((l, i) => (
                  <option key={i} value={i}>
                    {l.label}
                  </option>
                ))}
              </Select>
            }
          />
          <div className="divide-y divide-ink-100">
            {defs.map(([key, def]) => (
              <SettingField
                key={`${key}-${levelIdx}`}
                module={module.id}
                settingKey={key}
                def={def}
                level={level}
                rows={q.data!.rows}
                onSaved={q.reload}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function SettingField({
  module,
  settingKey,
  def,
  level,
  rows,
  onSaved,
}: {
  module: string;
  settingKey: string;
  def: SettingDef;
  level: Level;
  rows: Row[];
  onSaved: () => void;
}) {
  const allowed = RANK[level.scope_type] <= RANK[def.scope];
  const own = rows.find(
    (r) =>
      r.key === settingKey &&
      r.scope_type === level.scope_type &&
      r.brand_id === (level.scope_type === "market" ? r.brand_id : level.brand_id) &&
      r.market_id === level.market_id,
  );
  const effective = resolveSetting<unknown>(
    rows,
    module,
    settingKey,
    { brand: level.brand_id, market: level.market_id },
    def.default,
  );
  const [draft, setDraft] = useState<string>(toText(own ? own.value : effective, def));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const value = fromText(draft, def);
      const res = own
        ? await supabase.from("module_settings").update({ value }).eq("id", own.id)
        : await supabase
            .from("module_settings")
            .insert({
              module_id: module,
              key: settingKey,
              scope_type: level.scope_type,
              brand_id: level.scope_type === "market" ? null : level.brand_id,
              market_id: level.market_id,
              value,
            });
      if (res.error) throw new Error(res.error.message);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!own) return;
    const res = await supabase.from("module_settings").delete().eq("id", own.id);
    if (res.error) setError(res.error.message);
    else onSaved();
  }

  return (
    <div className="grid gap-3 px-5 py-4 sm:grid-cols-[1fr_16rem] sm:items-start">
      <div>
        <Label>{def.label}</Label>
        {def.help && <p className="mt-0.5 text-xs text-ink-500">{def.help}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {own ? <Badge tone="brand">Set here</Badge> : <Badge>Inherited</Badge>}
          {!allowed && <Badge tone="amber">Can only be set at {def.scope} level</Badge>}
        </div>
        <ErrorNote error={error} />
      </div>
      <div className="space-y-2">
        {def.type === "boolean" ? (
          <Select value={draft} disabled={!allowed} onChange={(e) => setDraft(e.target.value)}>
            <option value="true">On</option>
            <option value="false">Off</option>
          </Select>
        ) : def.type === "select" ? (
          <Select value={draft} disabled={!allowed} onChange={(e) => setDraft(e.target.value)}>
            {def.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            value={draft}
            disabled={!allowed}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={def.type === "number[]" ? "e.g. 3, 7" : undefined}
          />
        )}
        {allowed && (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save()} disabled={busy}>
              Save
            </Button>
            {own && level.scope_type !== "default" && (
              <Button size="sm" variant="ghost" onClick={() => void reset()}>
                Use inherited
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function toText(v: unknown, def: SettingDef): string {
  if (def.type === "number[]") return Array.isArray(v) ? v.join(", ") : "";
  return v == null ? "" : String(v);
}

function fromText(t: string, def: SettingDef): unknown {
  switch (def.type) {
    case "boolean":
      return t === "true";
    case "number": {
      const n = Number(t);
      if (!Number.isFinite(n)) throw new Error("Enter a number");
      if (def.min != null && n < def.min) throw new Error(`Must be at least ${def.min}`);
      if (def.max != null && n > def.max) throw new Error(`Must be at most ${def.max}`);
      return n;
    }
    case "number[]": {
      const parts = t
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);
      if (parts.some((n) => !Number.isFinite(n))) throw new Error("Enter numbers separated by commas");
      return parts;
    }
    default:
      return t;
  }
}
