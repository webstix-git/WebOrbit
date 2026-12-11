import { cn } from "@/lib/utils";

/**
 * Totals panel (MWF kit EstimateSummary): lines, then a highlighted total with tabular numbers.
 * Sticky beside a form on wide screens.
 */
export function SummaryPanel({
  title,
  lines,
  total,
  totalLabel,
  extra,
  footer,
  className,
}: {
  title: string;
  lines: readonly { label: React.ReactNode; value: React.ReactNode; muted?: boolean }[];
  total: React.ReactNode;
  totalLabel: string;
  extra?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <aside className={cn("ui-card p-5", className)} aria-label={title}>
      <h2 className="text-sm font-semibold text-ink-900">{title}</h2>
      {lines.length > 0 && (
        <dl className="mt-3 space-y-2 text-sm">
          {lines.map((l, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3">
              <dt className={cn("min-w-0", l.muted ? "text-ink-500" : "text-ink-700")}>{l.label}</dt>
              <dd className="shrink-0 tabular-nums text-ink-900">{l.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="ui-total mt-4 rounded-lg p-4">
        <p className="ui-total-label text-xs font-medium tracking-wide uppercase">{totalLabel}</p>
        <p className="mt-1 font-display text-3xl font-bold tabular-nums">{total}</p>
        {extra && <div className="ui-total-label mt-1 text-sm">{extra}</div>}
      </div>
      {footer && <div className="mt-4">{footer}</div>}
    </aside>
  );
}
