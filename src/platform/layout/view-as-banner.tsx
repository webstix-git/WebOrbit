import { useState } from "react";
import { Eye } from "lucide-react";
import { exitViewAs, viewingAs } from "@/platform/auth/view-as";

/** Shown on every page while a Super Admin is viewing the app as someone else. */
export function ViewAsBanner() {
  const [state] = useState(viewingAs);
  const [busy, setBusy] = useState(false);
  if (!state) return null;
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-400 px-4 py-2 text-sm text-ink-900"
      data-view-as
      role="status"
    >
      <Eye className="size-4" />
      <span>
        Viewing as <strong>{state.name}</strong>. Anything you change is saved as them.
      </span>
      <button
        type="button"
        disabled={busy}
        className="rounded-md bg-ink-900 px-3 py-1 text-xs font-medium text-white hover:bg-ink-800 disabled:opacity-60"
        onClick={() => {
          setBusy(true);
          void exitViewAs();
        }}
      >
        Exit · back to {state.adminName}
      </button>
    </div>
  );
}
