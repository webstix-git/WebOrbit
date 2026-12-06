import { useState } from "react";
import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";

interface AuditRow {
  id: number;
  at: string;
  actor_id: string | null;
  brand_id: string | null;
  table_name: string;
  row_id: string | null;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}
const TONE = { insert: "green", update: "blue", delete: "brand" } as const;

/** Changed fields between old and new, ignoring bookkeeping columns. */
function changes(r: AuditRow): string {
  if (r.action !== "update" || !r.old_data || !r.new_data) return "";
  const skip = new Set(["updated_at", "updated_by"]);
  return Object.keys(r.new_data)
    .filter((k) => !skip.has(k) && JSON.stringify(r.old_data![k]) !== JSON.stringify(r.new_data![k]))
    .map((k) => `${k}: ${JSON.stringify(r.old_data![k])} → ${JSON.stringify(r.new_data![k])}`)
    .join("; ");
}

export default function AuditPage() {
  const [table, setTable] = useState("");
  const q = useQuery(async () => {
    let query = supabase
      .from("audit_log")
      .select("id, at, actor_id, brand_id, table_name, row_id, action, old_data, new_data")
      .order("at", { ascending: false })
      .limit(200);
    if (table) query = query.eq("table_name", table);
    const [rows, people] = await Promise.all([
      query.then(unwrap),
      supabase.from("profiles").select("id, display_name, full_name, email").then(unwrap),
    ]);
    return {
      rows: rows as AuditRow[],
      people: new Map(
        (people as { id: string; display_name: string | null; full_name: string; email: string }[]).map((p) => [
          p.id,
          p.display_name || p.full_name || p.email,
        ]),
      ),
    };
  }, [table]);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Who changed what, and when. Latest 200 changes."
        actions={
          <Select className="w-48" value={table} onChange={(e) => setTable(e.target.value)}>
            <option value="">All tables</option>
            {[
              "profiles",
              "user_roles",
              "profile_markets",
              "roles",
              "role_permissions",
              "module_brands",
              "module_settings",
              "markets",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        }
      />
      <ErrorNote error={q.error} />
      {q.loading && !q.data ? (
        <PageSpinner />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs text-ink-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">When (your time)</th>
                <th className="px-4 py-2.5 font-medium">Who</th>
                <th className="px-4 py-2.5 font-medium">What</th>
                <th className="px-4 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {q.data?.rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-600">{new Date(r.at).toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-ink-800">
                    {r.actor_id ? (q.data!.people.get(r.actor_id) ?? "Unknown") : "System"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <Badge tone={TONE[r.action as keyof typeof TONE] ?? "neutral"}>{r.action}</Badge>{" "}
                    <code className="text-xs text-ink-600">{r.table_name}</code>
                  </td>
                  <td className="max-w-md break-words px-4 py-2.5 text-xs text-ink-500">
                    {changes(r) || (r.row_id ?? "")}
                  </td>
                </tr>
              ))}
              {q.data?.rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                    No changes recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
