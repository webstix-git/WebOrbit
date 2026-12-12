import * as React from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { cn } from "@/lib/utils";

/**
 * Header for a record page (UI standards 3 and 4).
 * - view mode:   Back · title · [extra] [Delete] [Edit]
 * - edit mode:   Back · title · [Cancel] [Save]
 * - create mode: Back · title · [Cancel] [Create …]   (used by …/new pages)
 */
export function RecordHeader({
  backTo,
  backLabel,
  title,
  subtitle,
  eyebrow,
  badges,
  mode,
  busy,
  canEdit,
  canDelete,
  onEdit,
  onCancel,
  onSave,
  onDelete,
  saveLabel,
  extra,
}: {
  backTo: string;
  backLabel: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Small line above the title, e.g. status and record number. */
  eyebrow?: React.ReactNode;
  badges?: React.ReactNode;
  mode: "view" | "edit" | "create";
  busy?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onEdit?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  onDelete?: () => void;
  saveLabel?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <Link to={backTo} className="ui-back mb-2 inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800">
        <ChevronLeft className="size-3.5" />
        {backLabel}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-600">{eyebrow}</div>}
          <h1 className="ui-h1 flex flex-wrap items-center gap-2">
            {title}
            {badges}
          </h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {mode === "view" ? (
            <>
              {extra}
              {canDelete && onDelete && (
                <Button key="delete" variant="outline" onClick={onDelete} disabled={busy}>
                  <Trash2 />
                  Delete
                </Button>
              )}
              {canEdit && onEdit && (
                <Button key="edit" onClick={onEdit}>
                  <Pencil />
                  Edit
                </Button>
              )}
            </>
          ) : (
            <>
              <Button key="cancel" variant="ghost" onClick={onCancel} disabled={busy}>
                Cancel
              </Button>
              <Button key="save" onClick={onSave} disabled={busy}>
                {saveLabel ?? (mode === "create" ? "Create" : "Save changes")}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * View/edit state for a record. `start()` copies the record into a draft; `cancel()` asks
 * before throwing away changes; leaving the browser tab with changes asks too.
 */
export function useEditable<T>(record: T | undefined) {
  const confirm = useConfirm();
  const [draft, setDraft] = React.useState<T | null>(null);
  const editing = draft !== null;
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(record);

  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    editing,
    dirty,
    draft,
    setDraft: setDraft as (v: T) => void,
    start: () => record !== undefined && setDraft(structuredClone(record)),
    done: () => setDraft(null),
    cancel: async () => {
      if (
        dirty &&
        !(await confirm({
          title: "Discard changes?",
          message: "Your changes have not been saved.",
          confirmLabel: "Discard",
        }))
      )
        return;
      setDraft(null);
    },
  };
}

/** Read-only label/value grid for view mode. Empty values show as "—". */
export function ViewFields({
  items,
  className,
}: {
  items: readonly { label: string; value: React.ReactNode; wide?: boolean; hidden?: boolean }[];
  className?: string;
}) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-4 sm:grid-cols-2", className)}>
      {items
        .filter((i) => !i.hidden)
        .map((i) => (
          <div key={i.label} className={cn(i.wide && "sm:col-span-2")}>
            <dt className="text-xs font-medium text-ink-500">{i.label}</dt>
            <dd className="mt-0.5 text-sm break-words whitespace-pre-line text-ink-900">
              {i.value === null || i.value === undefined || i.value === "" ? (
                <span className="text-ink-400">—</span>
              ) : (
                i.value
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}
