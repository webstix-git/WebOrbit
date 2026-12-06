import * as React from "react";
import { Dialog } from "./dialog";
import { Button } from "./button";

export interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger = red confirm button (deletes). */
  tone?: "danger" | "default";
}
type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = React.createContext<Ask | null>(null);

/** One confirmation dialog for the whole app (UI standard 7: every delete asks first). */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = React.useCallback<Ask>((options) => new Promise((resolve) => setState({ ...options, resolve })), []);
  const close = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {state && (
        <Dialog
          title={state.title}
          onClose={() => close(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                {state.cancelLabel ?? "Cancel"}
              </Button>
              <Button
                autoFocus
                data-confirm
                className={state.tone === "default" ? undefined : "bg-red-600 hover:bg-red-700"}
                onClick={() => close(true)}
              >
                {state.confirmLabel ?? (state.tone === "default" ? "Confirm" : "Delete")}
              </Button>
            </>
          }
        >
          {state.message && <div className="text-sm text-ink-600">{state.message}</div>}
        </Dialog>
      )}
    </ConfirmContext.Provider>
  );
}

/** `if (await confirm({ title: "Delete Acme?" })) …` */
export function useConfirm(): Ask {
  const ctx = React.useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return ctx;
}
