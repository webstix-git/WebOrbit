// TEMPLATE list page (docs/engineering/ui-standards.md): PageHeader with the "New" button top right,
// then a DataTable with search and filters. Rows open the detail page.
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";

export interface Item {
  id: string;
  name: string;
  status: "open" | "closed";
  created_at: string;
}
// Always list columns explicitly; never select("*") (docs/engineering/database.md).
export const ITEM_COLS = "id, name, status, created_at";

const columns: Column<Item>[] = [
  {
    key: "name",
    header: "Name",
    sortValue: (i) => i.name,
    render: (i) => (
      <Link to={i.id} className="font-medium text-ink-900 hover:underline">
        {i.name}
      </Link>
    ),
  },
  { key: "status", header: "Status", sortValue: (i) => i.status, render: (i) => i.status },
  {
    key: "created",
    header: "Created",
    sortValue: (i) => i.created_at,
    render: (i) => formatDate(i.created_at.slice(0, 10)),
  },
];
const filters: FilterDef<Item>[] = [
  {
    key: "status",
    label: "Status",
    options: [
      { value: "open", label: "Open" },
      { value: "closed", label: "Closed" },
    ],
    match: (i, v) => i.status === v,
  },
];

export default function ListPage() {
  const q = useQuery(
    () => supabase.from("template_items").select(ITEM_COLS).is("deleted_at", null).then(unwrap) as Promise<Item[]>,
    [],
  );
  return (
    <div>
      <PageHeader
        title="Template items"
        primaryAction={
          <Can perm="template_items.create">
            <LinkButton to="new">
              <Plus />
              New item
            </LinkButton>
          </Can>
        }
      />
      <DataTable
        rows={q.data ?? []}
        columns={columns}
        filters={filters}
        rowKey={(i) => i.id}
        rowHref={(i) => i.id}
        searchText={(i) => i.name}
        defaultSort={{ key: "created", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No items yet."
      />
    </div>
  );
}
