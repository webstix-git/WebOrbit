import * as React from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ComboOption {
  value: string;
  label: string;
  /** Second line / extra search text, e.g. an email or market. */
  hint?: string;
  disabled?: boolean;
}

/** Case-insensitive match on label and hint; every word must match. */
export function filterOptions(options: readonly ComboOption[], query: string): ComboOption[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...options];
  return options.filter((o) => {
    const text = `${o.label} ${o.hint ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Tallest the list gets (px); matches the old max-h-64. */
const LIST_MAX = 256;
const GAP = 12;

/**
 * Open the list upward when there isn't room for it below the control and there is more room above.
 * The list height is capped to the space on its side (never below 160px).
 */
export function listPlacement(rect: { top: number; bottom: number }, viewport: number): { up: boolean; max: number } {
  const below = viewport - rect.bottom - GAP;
  const above = rect.top - GAP;
  const up = below < LIST_MAX && above > below;
  return { up, max: Math.max(160, Math.min(LIST_MAX, up ? above : below)) };
}

interface BaseProps {
  options: readonly ComboOption[];
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  /** Text shown when nothing matches. */
  emptyText?: string;
  renderOption?: (o: ComboOption) => React.ReactNode;
}
interface SingleProps extends BaseProps {
  multiple?: false;
  value: string;
  onChange: (value: string) => void;
  /** Show an × to clear (value becomes ""). Default true. */
  clearable?: boolean;
}
interface MultiProps extends BaseProps {
  multiple: true;
  value: string[];
  onChange: (value: string[]) => void;
  clearable?: boolean;
}
export type ComboboxProps = SingleProps | MultiProps;

/**
 * Searchable dropdown (UI standard 5). Use instead of <select> everywhere.
 * Keyboard: type to filter, ↑/↓ to move, Enter to pick, Esc to close.
 */
export function Combobox(props: ComboboxProps) {
  const { options, id, placeholder = "Select…", disabled, className, emptyText = "No matches", renderOption } = props;
  const clearable = props.clearable ?? true;
  const listId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  /** Where the list opens: below (default) or above when the window has no room below. */
  const [place, setPlace] = React.useState<{ up: boolean; max: number }>({ up: false, max: LIST_MAX });
  const root = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLInputElement>(null);

  const selected = props.multiple ? props.value : props.value ? [props.value] : [];
  const shown = filterOptions(options, query);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  const close = React.useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const measure = () => {
      if (root.current) setPlace(listPlacement(root.current.getBoundingClientRect(), window.innerHeight));
    };
    measure();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, close]);
  function openList() {
    if (disabled) return;
    setOpen(true);
    setActive(0);
  }
  function pick(o: ComboOption) {
    if (o.disabled) return;
    if (props.multiple) {
      const has = props.value.includes(o.value);
      props.onChange(has ? props.value.filter((v) => v !== o.value) : [...props.value, o.value]);
      setQuery("");
      input.current?.focus();
    } else {
      props.onChange(o.value);
      close();
    }
  }
  function clear(e: React.MouseEvent) {
    e.stopPropagation();
    if (props.multiple) props.onChange([]);
    else props.onChange("");
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openList();
      else setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      if (open && shown[active]) {
        e.preventDefault();
        pick(shown[active]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        close();
      }
    } else if (e.key === "Backspace" && props.multiple && !query && props.value.length) {
      props.onChange(props.value.slice(0, -1));
    }
  }

  const singleLabel = !props.multiple && props.value ? labelOf(props.value) : "";

  return (
    <div ref={root} className={cn("relative", className)}>
      <div
        onClick={() => {
          openList();
          input.current?.focus();
        }}
        className={cn(
          "ui-combo flex min-h-(--ui-control-h) w-full cursor-text flex-wrap items-center gap-1 rounded-(--ui-control-radius) border border-ink-200 bg-white py-1 pr-14 pl-3 text-sm transition-colors",
          open && "ui-combo-open border-brand-500 ring-2 ring-brand-500/15",
          disabled && "cursor-not-allowed bg-ink-50 opacity-60",
        )}
      >
        {props.multiple &&
          props.value.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-1.5 py-0.5 text-xs text-ink-800"
            >
              {labelOf(v)}
              <button
                type="button"
                aria-label={`Remove ${labelOf(v)}`}
                className="text-ink-400 hover:text-ink-700"
                onClick={(e) => {
                  e.stopPropagation();
                  props.onChange(props.value.filter((x) => x !== v));
                }}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        {open && <Search aria-hidden className="size-3.5 shrink-0 text-ink-400" />}
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-label={props["aria-label"]}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          disabled={disabled}
          autoComplete="off"
          value={open ? query : singleLabel}
          placeholder={selected.length && props.multiple ? "" : singleLabel || (open ? "Type to search…" : placeholder)}
          onFocus={openList}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            if (!open) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            "h-7 min-w-16 flex-1 bg-transparent text-ink-900 outline-none placeholder:text-ink-400",
            open && singleLabel && "placeholder:text-ink-700",
          )}
        />
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-0.5">
        {clearable && selected.length > 0 && !disabled && (
          <button
            type="button"
            aria-label="Clear"
            onClick={clear}
            className="pointer-events-auto rounded p-0.5 text-ink-400 hover:text-ink-700"
          >
            <X className="size-3.5" />
          </button>
        )}
        <ChevronDown className="size-4 text-ink-400" />
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable={props.multiple || undefined}
          data-placement={place.up ? "top" : "bottom"}
          style={{ maxHeight: place.max }}
          className={cn(
            "absolute z-50 w-full min-w-48 overflow-auto rounded-lg border border-ink-200 bg-white py-1 shadow-lg",
            place.up ? "bottom-full mb-1" : "top-full mt-1",
          )}
        >
          {shown.length === 0 && <li className="px-3 py-2 text-sm text-ink-500">{emptyText}</li>}
          {shown.map((o, i) => {
            const isSel = selected.includes(o.value);
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={isSel}
                aria-disabled={o.disabled || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-ink-800",
                  i === active && "bg-ink-50",
                  o.disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <Check className={cn("size-4 shrink-0 text-brand-600", !isSel && "invisible")} />
                <span className="min-w-0 flex-1">
                  {renderOption ? (
                    renderOption(o)
                  ) : (
                    <>
                      <span className="block truncate">{o.label}</span>
                      {o.hint && <span className="block truncate text-xs text-ink-500">{o.hint}</span>}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
