import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { modules as registry } from "@/platform/modules/registry";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

interface Row {
  module_id: string;
  brand_id: string;
  enabled: boolean;
}

export default function ModulesPage() {
  const q = useQuery(async () => {
    const [mods, mb] = await Promise.all([
      supabase.from("modules").select("id, name, layer, description, sort").order("sort").then(unwrap),
      supabase.from("module_brands").select("module_id, brand_id, enabled").then(unwrap),
    ]);
    return { mods: mods as { id: string; name: string; layer: string; description: string | null }[], mb: mb as Row[] };
  }, []);
  const toast = useToast();

  async function toggle(module_id: string, brand_id: string, enabled: boolean) {
    const res = await supabase.from("module_brands").update({ enabled }).match({ module_id, brand_id });
    if (res.error) toast.error(res.error.message);
    else
      toast.success(
        `${enabled ? "Switched on" : "Switched off"} for ${brand_id === "webstix" ? "Webstix" : "Midwest"}.`,
      );
    void q.reload();
  }

  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title="Modules"
        description="Switch apps on or off for each company's site. Switching off hides the app and keeps its data."
      />
      <ErrorNote error={q.error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Module</th>
              <th className="px-4 py-2.5 font-medium">Layer</th>
              <th className="px-4 py-2.5 text-center font-medium">crm.webstix.com</th>
              <th className="px-4 py-2.5 text-center font-medium">app.midwestfamilyportal.com</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {q.data?.mods.map((m) => {
              const inCode = registry.some((r) => r.id === m.id);
              return (
                <tr key={m.id}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink-900">
                      {m.name} {!inCode && <Badge tone="amber">not in this build</Badge>}
                    </p>
                    <p className="text-xs text-ink-500">{m.description}</p>
                  </td>
                  <td className="px-4 py-2.5 capitalize text-ink-600">{m.layer}</td>
                  {(["webstix", "midwest"] as const).map((b) => {
                    const row = q.data!.mb.find((x) => x.module_id === m.id && x.brand_id === b);
                    return (
                      <td key={b} className="px-4 py-2.5 text-center">
                        <Switch
                          aria-label={`${m.name} on ${b}`}
                          checked={row?.enabled ?? false}
                          disabled={m.id === "home" || (m.id === "admin" && b === "webstix")}
                          onChange={(on) => void toggle(m.id, b, on)}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
