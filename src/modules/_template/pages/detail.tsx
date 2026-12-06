// TEMPLATE detail page: opens read-only; "Edit" switches to a form; delete asks first;
// results are toasts (UI standards 3, 7, 8).
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { ITEM_COLS, type Item } from "./list";

export default function DetailPage() {
  const { id = "" } = useParams();
  const q = useQuery(
    () => supabase.from("template_items").select(ITEM_COLS).eq("id", id).single().then(unwrap) as Promise<Item>,
    [id],
  );
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <Record item={q.data} reload={q.reload} />;
}

function Record({ item, reload }: { item: Item; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const edit = useEditable({ name: item.name });
  const [busy, setBusy] = useState(false);
  const canEdit = usePermission("template_items.edit");
  const canDelete = usePermission("template_items.delete");

  async function save() {
    setBusy(true);
    const res = await supabase.from("template_items").update({ name: edit.draft!.name.trim() }).eq("id", item.id);
    setBusy(false);
    if (res.error) return toast.error(res.error.message);
    toast.success("Saved.");
    edit.done();
    await reload();
  }
  async function remove() {
    if (!(await confirm({ title: `Delete ${item.name}?`, confirmLabel: "Delete" }))) return;
    const res = await supabase
      .from("template_items")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", item.id);
    if (res.error) return toast.error(res.error.message);
    toast.success(`${item.name} deleted.`);
    navigate("..", { relative: "path" });
  }

  return (
    <div className="max-w-3xl">
      <RecordHeader
        backTo=".."
        backLabel="Template items"
        title={item.name}
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit}
        canDelete={canDelete}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
      />
      <Card className="p-5">
        {edit.editing ? (
          <FormField label="Name" htmlFor="ti-name">
            <Input id="ti-name" value={edit.draft!.name} onChange={(e) => edit.setDraft({ name: e.target.value })} />
          </FormField>
        ) : (
          <ViewFields
            items={[
              { label: "Name", value: item.name },
              { label: "Status", value: item.status },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
