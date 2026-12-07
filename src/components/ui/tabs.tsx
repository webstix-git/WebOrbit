import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface TabItem<T extends string = string> {
  value: T;
  label: React.ReactNode;
  /** Small count shown after the label. */
  count?: number;
}

/** Underline tabs (UI standard 6). Pair with useTabParam() to keep the tab in the URL. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "mb-5 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0] shadow-ink-200",
        className,
      )}
    >
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "border-brand-600 text-ink-900" : "border-transparent text-ink-500 hover:text-ink-800",
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className="rounded-full bg-ink-100 px-1.5 text-[11px] text-ink-600 tabular-nums">{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The current tab from ?tab=, falling back to the first. */
export function useTabParam<T extends string>(values: readonly T[], key = "tab"): [T, (v: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key) as T | null;
  const value = raw && values.includes(raw) ? raw : values[0];
  const set = (v: T) =>
    setParams(
      (p) => {
        if (v === values[0]) p.delete(key);
        else p.set(key, v);
        return p;
      },
      { replace: true },
    );
  return [value, set];
}
