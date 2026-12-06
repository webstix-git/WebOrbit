import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";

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
const LIMIT = 500;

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
  const q = useQuery(async () => {
    const [rows, people] = await Promise.all([
      supabase
        .from("audit_log")
        .select("id, at, actor_id, brand_id, table_name, row_id, action, old_data, new_data")
        .order("at", { ascending: false })
        .limit(LIMIT)
        .then(unwrap),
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
  }, []);
  const rows = q.data?.rows ?? [];
  const who = (r: AuditRow) => (r.actor_id ? (q.data?.people.get(r.actor_id) ?? "Unknown") : "System");

  const columns: Column<AuditRow>[] = [
    {
      key: "at",
      header: "When (your time)",
      sortValue: (r) => r.at,
      className: "whitespace-nowrap",
      render: (r) => new Date(r.at).toLocaleString(),
    },
    { key: "who", header: "Who", sortValue: who, render: who },
    {
      key: "what",
      header: "What",
      sortValue: (r) => r.table_name,
      className: "whitespace-nowrap",
      render: (r) => (
        <>
          <Badge tone={TONE[r.action as keyof typeof TONE] ?? "neutral"}>{r.action}</Badge>{" "}
          <code className="text-xs text-ink-600">{r.table_name}</code>
        </>
      ),
    },
    {
      key: "details",
      header: "Details",
      className: "max-w-md break-words text-xs text-ink-500",
      render: (r) => changes(r) || (r.row_id ?? ""),
    },
  ];
  const tables = [...new Set(rows.map((r) => r.table_name))].toSorted();
  const actors = [...new Set(rows.map(who))].toSorted();
  const filters: FilterDef<AuditRow>[] = [
    {
      key: "table",
      label: "Table",
      options: tables.map((t) => ({ value: t, label: t })),
      match: (r, v) => r.table_name === v,
    },
    {
      key: "action",
      label: "Action",
      options: ["insert", "update", "delete"].map((a) => ({ value: a, label: a })),
      match: (r, v) => r.action === v,
    },
    { key: "who", label: "Who", options: actors.map((a) => ({ value: a, label: a })), match: (r, v) => who(r) === v },
  ];

  return (
    <div>
      <PageHeader title="Audit log" description={`Who changed what, and when. Latest ${LIMIT} changes.`} />
      <DataTable
        rows={rows}
        columns={columns}
        filters={filters}
        rowKey={(r) => String(r.id)}
        searchText={(r) => `${r.table_name} ${who(r)} ${changes(r)} ${r.row_id ?? ""}`}
        searchPlaceholder="Search changes"
        defaultSort={{ key: "at", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No changes recorded yet."
      />
    </div>
  );
}
