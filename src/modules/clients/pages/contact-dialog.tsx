import { useState } from "react";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { api, blankToNull, type Contact, type ContactInput } from "../api";

export function ContactDialog({
  orgId,
  contact,
  isFirst,
  onClose,
  onSaved,
}: {
  orgId: string;
  contact: Contact | null;
  isFirst: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const canDelete = usePermission("clients.delete");
  const [v, setV] = useState<ContactInput>(
    contact
      ? (({ id: _id, profile_id: _p, ...rest }) => rest)(contact)
      : {
          organization_id: orgId,
          first_name: "",
          last_name: "",
          email: "",
          phone: "",
          mobile: "",
          job_title: "",
          is_primary: isFirst,
          notes: "",
        },
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ContactInput>(k: K, val: ContactInput[K]) => setV({ ...v, [k]: val });
  const text = (k: keyof ContactInput) => (v[k] as string | null) ?? "";

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  function save() {
    if (!`${v.first_name}${v.last_name}${v.email ?? ""}`.trim()) return setError("Enter a name or an email.");
    const clean = blankToNull({ ...v, email: v.email?.trim().toLowerCase() ?? "" });
    return run(() =>
      api.saveContact(contact?.id ?? null, {
        ...clean,
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
      }),
    );
  }

  return (
    <Dialog
      title={contact ? "Edit contact" : "Add contact"}
      onClose={onClose}
      footer={
        <>
          {contact && canDelete && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={busy}
              onClick={() => void run(() => api.deleteContact(contact.id))}
            >
              Remove
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <ErrorNote error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="First name" htmlFor="ct-first">
          <Input id="ct-first" value={v.first_name} onChange={(e) => set("first_name", e.target.value)} />
        </FormField>
        <FormField label="Last name" htmlFor="ct-last">
          <Input id="ct-last" value={v.last_name} onChange={(e) => set("last_name", e.target.value)} />
        </FormField>
        <FormField label="Email" htmlFor="ct-email" className="sm:col-span-2">
          <Input id="ct-email" type="email" value={text("email")} onChange={(e) => set("email", e.target.value)} />
        </FormField>
        <FormField label="Phone" htmlFor="ct-phone">
          <Input id="ct-phone" type="tel" value={text("phone")} onChange={(e) => set("phone", e.target.value)} />
        </FormField>
        <FormField label="Mobile" htmlFor="ct-mobile">
          <Input id="ct-mobile" type="tel" value={text("mobile")} onChange={(e) => set("mobile", e.target.value)} />
        </FormField>
        <FormField label="Job title" htmlFor="ct-title" className="sm:col-span-2">
          <Input id="ct-title" value={text("job_title")} onChange={(e) => set("job_title", e.target.value)} />
        </FormField>
        <FormField label="Internal notes" htmlFor="ct-notes" className="sm:col-span-2">
          <Textarea id="ct-notes" value={text("notes")} onChange={(e) => set("notes", e.target.value)} />
        </FormField>
        <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
          <input type="checkbox" checked={v.is_primary} onChange={(e) => set("is_primary", e.target.checked)} />
          Primary contact
        </label>
      </div>
    </Dialog>
  );
}
