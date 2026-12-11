import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Choice<T extends string> {
  value: T;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Right-aligned extra, e.g. a price. */
  aside?: React.ReactNode;
  disabled?: boolean;
}

/**
 * Large selectable cards (MWF kit ChoiceCards). Single choice by default; `multiple` toggles each card.
 * Selected = brand border, tint and ring.
 */
export function ChoiceCards<T extends string>({
  options,
  value,
  onToggle,
  multiple,
  columns = 2,
  className,
  name,
}: {
  options: readonly Choice<T>[];
  value: readonly T[];
  onToggle: (v: T) => void;
  multiple?: boolean;
  columns?: 1 | 2 | 3;
  className?: string;
  name: string;
}) {
  return (
    <div
      role={multiple ? "group" : "radiogroup"}
      aria-label={name}
      className={cn(
        "grid gap-3",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 xl:grid-cols-3",
        className,
      )}
    >
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role={multiple ? "checkbox" : "radio"}
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onToggle(o.value)}
            className={cn(
              "flex w-full items-start gap-3 rounded-xl border bg-white p-4 text-left transition-colors disabled:opacity-50",
              on
                ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20"
                : "border-ink-200 hover:border-brand-300 hover:bg-brand-50/40",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center border",
                multiple ? "rounded-md" : "rounded-full",
                on ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300 bg-white",
              )}
            >
              {on && <Check className="size-3.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink-900">{o.title}</span>
              {o.description && <span className="mt-0.5 block text-sm text-ink-600">{o.description}</span>}
            </span>
            {o.aside && <span className="shrink-0 text-right text-sm font-semibold text-ink-900">{o.aside}</span>}
          </button>
        );
      })}
    </div>
  );
}
