import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

/**
 * A "⋯" button with a short list of actions (a table row or a page header). Esc, a click outside or scrolling the
 * page closes it. The list floats above the page (portal, fixed position) so a card never clips or covers it, and
 * opens upwards when there is no room below.
 */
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
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      !!t && (box.current?.contains(t as Node) || menu.current?.contains(t as Node));
    const close = (e: PointerEvent) => !inside(e.target) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const shut = (e: Event) => !inside(e.target) && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [open]);

  // Place the list next to the button: below it, or above when the screen has no room below.
  useLayoutEffect(() => {
    const m = menu.current;
    const b = box.current?.getBoundingClientRect();
    if (!open || !m || !b) return;
    const gap = 6;
    const h = m.offsetHeight;
    const above = up || (b.bottom + gap + h > window.innerHeight - 8 && b.top - gap - h > 8);
    m.style.top = `${above ? b.top - gap - h : b.bottom + gap}px`;
    // Line up with the trigger's left or right edge, but keep the menu 8px inside the screen.
    const w = m.offsetWidth;
    const want = align === "right" ? b.right - w : b.left;
    m.style.left = `${Math.max(8, Math.min(want, window.innerWidth - w - 8))}px`;
    m.style.visibility = "visible";
  }, [open, up, align]);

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
      {open &&
        createPortal(
          <div
            id={id}
            ref={menu}
            role="menu"
            style={{ position: "fixed", top: 0, visibility: "hidden" }}
            className="ui-menu z-[70] w-max min-w-56 rounded-xl border border-ink-200 bg-white p-1 shadow-lg"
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
          </div>,
          document.body,
        )}
    </div>
  );
}
