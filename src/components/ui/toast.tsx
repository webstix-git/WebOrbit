import * as React from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** How long a toast stays on screen (UI standard 8). */
export const TOAST_MS = 6000;

export type ToastTone = "success" | "error" | "info";
interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}
/** One button on a toast, e.g. Undo. Clicking it runs `run` and closes the toast. */
export interface ToastAction {
  label: string;
  run: () => void;
}
export interface Toaster {
  success: (message: string, action?: ToastAction) => void;
  error: (message: string, action?: ToastAction) => void;
  info: (message: string, action?: ToastAction) => void;
}

const ToastContext = React.createContext<Toaster | null>(null);

/** Toasts at the top of the screen, stacked, auto-hidden after 6 s (paused while hovered). */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const nextId = React.useRef(1);
  const dismiss = React.useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const toaster = React.useMemo<Toaster>(() => {
    const push = (tone: ToastTone) => (message: string, action?: ToastAction) =>
      setItems((all) => [...all.slice(-3), { id: nextId.current++, tone, message, action }]);
    return { success: push("success"), error: push("error"), info: push("info") };
  }, []);
  return (
    <ToastContext.Provider value={toaster}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4"
      >
        {items.map((t) => (
          <ToastCard key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const toneStyle: Record<ToastTone, { icon: React.ElementType; cls: string }> = {
  success: { icon: CircleCheck, cls: "text-emerald-400" },
  error: { icon: CircleAlert, cls: "text-red-400" },
  info: { icon: Info, cls: "text-sky-300" },
};

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = React.useState(false);
  React.useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [paused, item.id, onDismiss]);
  const { icon: Icon, cls } = toneStyle[item.tone];
  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      data-toast={item.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-lg bg-ink-900 px-4 py-3 text-sm text-white shadow-lg"
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} />
      <span className="flex-1">{item.message}</span>
      {item.action && (
        <button
          type="button"
          className="rounded px-1.5 text-sm font-semibold text-white underline underline-offset-2 hover:text-ink-200"
          onClick={() => {
            item.action!.run();
            onDismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => onDismiss(item.id)}
        className="rounded p-0.5 text-ink-300 hover:text-white"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

export function useToast(): Toaster {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
