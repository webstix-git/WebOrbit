import { useState } from "react";
import { Plus, Tags } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Combobox } from "@/components/ui/combobox";
import { RadioGroup } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { api, CYCLE_LABEL, money, type BillingCycle, type Category, type Service, type ServiceInput } from "../api";

/** The catalog. Items are small, so they are edited in a side panel (UI standard 4). */
export default function CatalogPage() {
  const canManage = usePermission("services.manage_catalog");
  const q = useQuery(() => Promise.all([api.categories(), api.services()]), []);
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [categories, services] = q.data ?? [[], []];
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  const columns: Column<Service>[] = [
    {
      key: "name",
      header: "Service",
      sortValue: (s) => s.name,
      render: (s) => (
        <>
          <span className="font-medium text-ink-900">{s.name}</span>
          {s.description && <span className="block text-xs text-ink-500">{s.description}</span>}
        </>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortValue: (s) => (s.category_id ? catName.get(s.category_id) : null),
      render: (s) => (s.category_id ? catName.get(s.category_id) : "—"),
    },
    {
      key: "cycle",
      header: "Usual billing",
      sortValue: (s) => s.default_billing_cycle,
      render: (s) => CYCLE_LABEL[s.default_billing_cycle],
    },
    {
      key: "price",
      header: "Usual price",
      align: "right",
      sortValue: (s) => s.default_price,
      render: (s) => money(s.default_price),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => (s.is_active ? 0 : 1),
      render: (s) => <Badge tone={s.is_active ? "green" : "neutral"}>{s.is_active ? "Offered" : "Retired"}</Badge>,
    },
    {
      key: "edit",
      header: "",
      hidden: !canManage,
      align: "right",
      render: (s) => (
        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
          Edit
        </Button>
      ),
    },
  ];
  const filters: FilterDef<Service>[] = [
    {
      key: "category",
      label: "Category",
      options: categories.map((c) => ({ value: c.id, label: c.name })),
      match: (s, v) => s.category_id === v,
    },
    {
      key: "offered",
      label: "Status",
      options: [
        { value: "yes", label: "Offered" },
        { value: "no", label: "Retired" },
      ],
      match: (s, v) => s.is_active === (v === "yes"),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Service catalog"
        description="What WebStix sells. Any client, WebStix or Midwest, can be given these services."
        actions={
          canManage ? (
            <Button variant="outline" onClick={() => setShowCategories(true)}>
              <Tags />
              Categories
            </Button>
          ) : undefined
        }
        primaryAction={
          canManage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus />
              New service
            </Button>
          ) : undefined
        }
      />
      <DataTable
        rows={services}
        columns={columns}
        filters={filters}
        rowKey={(s) => s.id}
        searchText={(s) => `${s.name} ${s.description ?? ""}`}
        searchPlaceholder="Search services"
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="The catalog is empty."
      />
      {editing && (
        <ServiceSheet
          service={editing === "new" ? null : editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void q.reload();
          }}
        />
      )}
      {showCategories && (
        <CategoriesSheet
          categories={categories}
          onClose={() => setShowCategories(false)}
          onSaved={() => void q.reload()}
        />
      )}
    </div>
  );
}

function CategoriesSheet({
  categories,
  onClose,
  onSaved,
}: {
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  async function add() {
    if (!name.trim()) return toast.error("Enter the category name.");
    try {
      await api.saveCategory(null, name.trim());
      toast.success(`Category "${name.trim()}" added.`);
      setName("");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Sheet title="Categories" onClose={onClose}>
      <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
        {categories.map((c) => (
          <li key={c.id} className="px-3 py-2 text-sm text-ink-800">
            {c.name}
          </li>
        ))}
        {categories.length === 0 && <li className="px-3 py-4 text-sm text-ink-500">No categories yet.</li>}
      </ul>
      <div className="flex gap-2">
        <Input
          aria-label="New category"
          placeholder="New category name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button variant="outline" onClick={() => void add()}>
          Add
        </Button>
      </div>
    </Sheet>
  );
}

function ServiceSheet({
  service,
  categories,
  onClose,
  onSaved,
}: {
  service: Service | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [v, setV] = useState<ServiceInput>(
    service
      ? (({ id: _id, ...rest }) => rest)(service)
      : {
          category_id: null,
          name: "",
          description: null,
          default_billing_cycle: "monthly",
          default_price: null,
          is_active: true,
        },
  );
  const toast = useToast();
  const set = <K extends keyof ServiceInput>(k: K, val: ServiceInput[K]) => setV({ ...v, [k]: val });
  async function save() {
    if (!v.name.trim()) return toast.error("Enter the service name.");
    try {
      await api.saveService(service?.id ?? null, {
        ...v,
        name: v.name.trim(),
        description: v.description?.trim() || null,
      });
      toast.success(service ? "Service saved." : "Service added to the catalog.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Sheet
      title={service ? "Edit service" : "New service"}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <FormField label="Name" htmlFor="sv-name" className="sm:col-span-2">
          <Input id="sv-name" value={v.name} onChange={(e) => set("name", e.target.value)} />
        </FormField>
        <FormField label="Category" htmlFor="sv-cat">
          <Combobox
            id="sv-cat"
            placeholder="None"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            value={v.category_id ?? ""}
            onChange={(id) => set("category_id", id || null)}
          />
        </FormField>
        <FormField label="Usual billing" className="sm:col-span-2">
          <RadioGroup
            name="sv-cycle"
            value={v.default_billing_cycle}
            onChange={(c) => set("default_billing_cycle", c)}
            options={Object.entries(CYCLE_LABEL).map(([k, label]) => ({ value: k as BillingCycle, label }))}
          />
        </FormField>
        <FormField label="Usual price (USD)" htmlFor="sv-price">
          <Input
            id="sv-price"
            type="number"
            min="0"
            step="0.01"
            value={v.default_price ?? ""}
            onChange={(e) => set("default_price", e.target.value === "" ? null : Number(e.target.value))}
          />
        </FormField>
        <Switch
          className="sm:col-span-2"
          checked={v.is_active}
          onChange={(on) => set("is_active", on)}
          label="Offered"
          hint="Switch off to retire it; clients who have it keep it."
        />
        <FormField label="Description" htmlFor="sv-desc" className="sm:col-span-2">
          <Textarea id="sv-desc" value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} />
        </FormField>
      </div>
    </Sheet>
  );
}
