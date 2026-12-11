import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MenuAction {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  run: () => void;
  danger?: boolean;
}

/** A "⋯" button with a short list of actions (a table row or a page header). Esc or a click outside closes it. */
export function RowMenu({ label, actions, className }: { label: string; actions: MenuAction[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (actions.length === 0) return null;
  return (
    <div ref={box} className={cn("relative inline-block text-left", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="ui-icon-button grid size-9 place-items-center rounded-lg border border-ink-200 bg-white text-ink-600 hover:bg-ink-50 hover:text-ink-900"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          className="absolute right-0 z-30 mt-1 w-52 rounded-xl border border-ink-200 bg-white p-1 shadow-lg"
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                a.run();
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-ink-50 [&_svg]:size-4",
                a.danger ? "text-red-700 [&_svg]:text-red-500" : "text-ink-700 [&_svg]:text-ink-400",
              )}
            >
              {a.icon && <a.icon />}
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
