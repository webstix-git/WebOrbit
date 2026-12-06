import { useState } from "react";
import { Plus } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { api, CYCLE_LABEL, money, type BillingCycle, type Category, type Service, type ServiceInput } from "../api";

export default function CatalogPage() {
  const canManage = usePermission("services.manage_catalog");
  const q = useQuery(() => Promise.all([api.categories(), api.services()]), []);
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (q.loading && !q.data) return <PageSpinner />;
  const [categories, services] = q.data ?? [[], []];
  const groups: (Category | null)[] = [...categories, null];

  async function addCategory() {
    if (!newCategory.trim()) return;
    try {
      await api.saveCategory(null, newCategory.trim());
      setNewCategory("");
      void q.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Service catalog"
        description="What WebStix sells. Any client, WebStix or Midwest, can be given these services."
        actions={
          canManage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              New service
            </Button>
          ) : undefined
        }
      />
      <ErrorNote error={error ?? q.error} />
      <div className="space-y-4">
        {groups.map((cat) => {
          const items = services.filter((s) => s.category_id === (cat?.id ?? null));
          if (!cat && items.length === 0) return null;
          return (
            <Card key={cat?.id ?? "none"}>
              <CardHeader title={cat?.name ?? "No category"} />
              <ul className="divide-y divide-ink-100">
                {items.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span>
                      <span className="font-medium text-ink-900">{s.name}</span>
                      {!s.is_active && (
                        <Badge className="ml-2" tone="neutral">
                          Retired
                        </Badge>
                      )}
                      {s.description && <span className="block text-xs text-ink-500">{s.description}</span>}
                    </span>
                    <span className="flex items-center gap-3 text-ink-600">
                      {CYCLE_LABEL[s.default_billing_cycle]} · {money(s.default_price)}
                      {canManage && (
                        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
                          Edit
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
                {items.length === 0 && (
                  <li className="px-5 py-5 text-sm text-ink-500">No services in this category.</li>
                )}
              </ul>
            </Card>
          );
        })}
      </div>
      {canManage && (
        <div className="mt-4 flex gap-2">
          <Input
            className="max-w-xs"
            aria-label="New category"
            placeholder="New category name"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
          <Button variant="outline" onClick={() => void addCategory()}>
            Add category
          </Button>
        </div>
      )}
      {editing && (
        <ServiceDialog
          service={editing === "new" ? null : editing}
          categories={categories}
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

function ServiceDialog({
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
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ServiceInput>(k: K, val: ServiceInput[K]) => setV({ ...v, [k]: val });
  async function save() {
    if (!v.name.trim()) return setError("Enter the service name.");
    try {
      await api.saveService(service?.id ?? null, {
        ...v,
        name: v.name.trim(),
        description: v.description?.trim() || null,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Dialog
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
      <ErrorNote error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor="sv-name" className="sm:col-span-2">
          <Input id="sv-name" value={v.name} onChange={(e) => set("name", e.target.value)} />
        </FormField>
        <FormField label="Category" htmlFor="sv-cat">
          <Select id="sv-cat" value={v.category_id ?? ""} onChange={(e) => set("category_id", e.target.value || null)}>
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Usual billing" htmlFor="sv-cycle">
          <Select
            id="sv-cycle"
            value={v.default_billing_cycle}
            onChange={(e) => set("default_billing_cycle", e.target.value as BillingCycle)}
          >
            {Object.entries(CYCLE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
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
        <FormField label="Status" htmlFor="sv-active">
          <Select
            id="sv-active"
            value={String(v.is_active)}
            onChange={(e) => set("is_active", e.target.value === "true")}
          >
            <option value="true">Offered</option>
            <option value="false">Retired (kept on existing clients)</option>
          </Select>
        </FormField>
        <FormField label="Description" htmlFor="sv-desc" className="sm:col-span-2">
          <Textarea id="sv-desc" value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} />
        </FormField>
      </div>
    </Dialog>
  );
}
