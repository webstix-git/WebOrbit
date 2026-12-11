import { useState } from "react";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api, invalidateLookups, type ListItem, type ListTable, type TaskTypeItem, type TypeLink } from "../api";

const LISTS: Record<ListTable, { label: string; one: string }> = {
  task_categories: { label: "Task types", one: "task type" },
  internal_projects: { label: "Internal projects", one: "internal project" },
  task_types: { label: "Activity (old)", one: "activity" },
};
const LINKS: Record<TypeLink, string> = { projects: "Projects", tickets: "Tickets (later)", seo: "SEO (later)" };
const KEYS = Object.keys(LISTS) as ListTable[];

/** Task lists (Settings): task types (with the module each links to), internal projects, the old activity list. Items are small, so they edit in a side panel. */
export default function TaskListsPage() {
  const [table, setTable] = useTabParam(KEYS, "list");
  const q = useQuery<ListItem[]>(() => (table === "task_categories" ? api.taskTypes() : api.list(table)), [table]);
  const [open, setOpen] = useState<ListItem | "new" | null>(null);
  const meta = LISTS[table];
  const columns: Column<ListItem>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (i) => i.name,
      render: (i) => <span className="font-medium text-ink-900">{i.name}</span>,
    },
    {
      key: "links",
      header: "Links to",
      hidden: table !== "task_categories",
      render: (i) => {
        const link = (i as TaskTypeItem).links_to;
        return link ? <Badge tone="blue">{LINKS[link]}</Badge> : "—";
      },
    },
    { key: "sort", header: "Order", align: "right", sortValue: (i) => i.sort_order, render: (i) => i.sort_order },
    {
      key: "active",
      header: "Status",
      sortValue: (i) => (i.is_active ? 0 : 1),
      render: (i) => (i.is_active ? <Badge tone="green">In use</Badge> : <Badge>Hidden</Badge>),
    },
  ];
  return (
    <div>
      <PageHeader
        title="Task lists"
        description="The choices people pick from on a task. Hide an item instead of deleting it once tasks use it."
        primaryAction={
          <Button onClick={() => setOpen("new")}>
            <Plus /> New {meta.one}
          </Button>
        }
      />
      <Tabs items={KEYS.map((k) => ({ value: k, label: LISTS[k].label }))} value={table} onChange={setTable} />
      <DataTable
        key={table}
        rows={q.data ?? []}
        columns={columns}
        rowKey={(i) => i.id}
        onRowClick={setOpen}
        searchText={(i) => i.name}
        searchPlaceholder={`Search ${meta.label.toLowerCase()}`}
        defaultSort={{ key: "sort", dir: "asc" }}
        loading={q.loading}
        error={q.error}
      />
      {open && (
        <ItemSheet
          table={table}
          item={open === "new" ? null : open}
          nextSort={Math.max(0, ...(q.data ?? []).map((i) => i.sort_order)) + 10}
          onClose={() => setOpen(null)}
          reload={q.reload}
        />
      )}
    </div>
  );
}

function ItemSheet({
  table,
  item,
  nextSort,
  onClose,
  reload,
}: {
  table: ListTable;
  item: ListItem | null;
  nextSort: number;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const meta = LISTS[table];
  const [v, setV] = useState({
    name: item?.name ?? "",
    sort_order: item?.sort_order ?? nextSort,
    is_active: item?.is_active ?? true,
  });
  const [busy, setBusy] = useState(false);

  async function run(p: () => Promise<void>, message: string) {
    setBusy(true);
    try {
      await p();
      toast.success(message);
      onClose();
      await reload();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg.includes("foreign key") ? `Tasks use this ${meta.one}; hide it instead.` : msg);
      setBusy(false);
    }
  }
  async function save() {
    if (!v.name.trim()) return toast.error("Give it a name.");
    await run(
      () => api.saveListItem(table, item?.id ?? null, { ...v, name: v.name.trim() }).then(invalidateLookups),
      item ? `"${v.name.trim()}" saved.` : `"${v.name.trim()}" added.`,
    );
  }
  async function remove() {
    if (!item) return;
    const ok = await confirm({
      title: `Delete "${item.name}"?`,
      message: `Only possible while no task uses this ${meta.one}.`,
      confirmLabel: `Delete ${meta.one}`,
    });
    if (ok) await run(() => api.removeListItem(table, item.id).then(invalidateLookups), `"${item.name}" deleted.`);
  }

  return (
    <Sheet
      title={item ? `Edit ${meta.one}` : `New ${meta.one}`}
      onClose={onClose}
      footer={
        <div className="flex justify-between gap-2">
          {item ? (
            <Button variant="outline" disabled={busy} onClick={() => void remove()}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {item ? "Save" : "Add"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <FormField label="Name" htmlFor="li-name">
          <Input id="li-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </FormField>
        <FormField label="Order" htmlFor="li-sort" hint="Lower numbers come first.">
          <Input
            id="li-sort"
            type="number"
            value={v.sort_order}
            onChange={(e) => setV({ ...v, sort_order: Number(e.target.value) || 0 })}
          />
        </FormField>
        <Switch
          checked={v.is_active}
          onChange={(on) => setV({ ...v, is_active: on })}
          label="In use"
          hint="Hidden items stay on old tasks but can't be picked for new ones."
        />
      </div>
    </Sheet>
  );
}
