import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MenuAction {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  run: () => void;
  danger?: boolean;
  /** Choice menus: the selected option shows a tick. */
  checked?: boolean;
}

/** A "⋯" button with a short list of actions (a table row or a page header). Esc or a click outside closes it. */
export function RowMenu({
  label,
  actions,
  className,
  trigger,
  align = "right",
  up = false,
}: {
  label: string;
  actions: MenuAction[];
  className?: string;
  /** Button content instead of "⋯" (e.g. "All statuses · 6"). */
  trigger?: React.ReactNode;
  align?: "left" | "right";
  /** Open above the button (a bar docked at the bottom of the screen). */
  up?: boolean;
}) {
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
        className={
          trigger
            ? "inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-800 hover:bg-ink-100 [&_svg]:size-4"
            : "ui-icon-button grid size-9 place-items-center rounded-lg border border-ink-200 bg-white text-ink-600 hover:bg-ink-50 hover:text-ink-900"
        }
      >
        {trigger ?? <MoreHorizontal className="size-4" />}
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          className={cn(
            "absolute z-30 w-max min-w-56",
            up ? "bottom-full mb-1" : "mt-1",
            align === "right" ? "right-0" : "left-0",
            "ui-menu rounded-xl border border-ink-200 bg-white p-1 shadow-lg",
          )}
        >
          {actions.map((a, i) => (
            <Fragment key={a.label}>
              {a.danger && i > 0 && !actions[i - 1].danger && (
                <div role="separator" className="ui-menu-sep my-1 border-t border-ink-100" />
              )}
              <button
                type="button"
                role={a.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={a.checked}
                onClick={() => {
                  setOpen(false);
                  a.run();
                }}
                className={cn(
                  "ui-menu-item flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-ink-50 [&_svg]:size-4",
                  a.danger ? "ui-menu-danger text-red-700 [&_svg]:text-red-600" : "text-ink-800 [&_svg]:text-ink-600",
                )}
              >
                {a.icon && <a.icon />}
                <span className="flex-1">{a.label}</span>
                {a.checked && <Check className="text-brand-600" />}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
