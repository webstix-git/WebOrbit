// TEMPLATE new page: a new main record is a page at …/new, never a pop-up (UI standard 4).
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { useToast } from "@/components/ui/toast";

export default function NewPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!name.trim()) return toast.error("Enter a name.");
    setBusy(true);
    try {
      const { id } = (await supabase
        .from("template_items")
        .insert({ name: name.trim() })
        .select("id")
        .single()
        .then(unwrap)) as { id: string };
      toast.success("Item created.");
      navigate(`../${id}`, { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl">
      <RecordHeader
        backTo=".."
        backLabel="Template items"
        title="New item"
        mode="create"
        busy={busy}
        onCancel={() => navigate("..", { relative: "path" })}
        onSave={() => void save()}
      />
      <Card className="p-5">
        <FormField label="Name" htmlFor="ti-name">
          <Input id="ti-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
      </Card>
    </div>
  );
}
