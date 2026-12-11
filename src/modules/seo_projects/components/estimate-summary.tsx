import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { price } from "../lib/pricing";

/** Estimate summary card (estimate page and wizard): a few lines, then the monthly total in a white box. */
export function EstimateSummary({
  lines,
  monthly,
  hint,
  footer,
  title = "Estimate summary",
  className,
}: {
  lines: readonly { label: React.ReactNode; value: React.ReactNode; strong?: boolean; muted?: boolean }[];
  monthly: number;
  /** Shown instead of the lines when there is nothing to sum yet. */
  hint?: string;
  /** A small line under the total (e.g. who it is for). */
  footer?: React.ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <section className={cn("ui-card ui-summary p-5", className)} aria-label={title}>
      <div className="mb-3 flex items-center gap-3">
        <span className="ui-summary-icon grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
          <Sparkles className="size-5" />
        </span>
        <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
      </div>
      {hint ? (
        <p className="py-2 text-center text-sm text-ink-600">{hint}</p>
      ) : (
        <dl className="divide-y divide-ink-100 text-sm">
          {lines.map((l, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt
                className={cn(
                  "min-w-0",
                  l.strong ? "font-semibold text-ink-900" : l.muted ? "text-ink-500" : "text-ink-600",
                )}
              >
                {l.label}
              </dt>
              <dd className={cn("shrink-0 tabular-nums", l.muted ? "text-ink-500" : "font-semibold text-ink-900")}>
                {l.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="ui-month-total mt-3 rounded-xl border border-ink-100 bg-white p-4 text-center">
        <p className="text-sm font-medium text-ink-600">Monthly total</p>
        <p className="font-display text-4xl font-bold text-ink-900 tabular-nums">
          {price(monthly)}
          <span className="text-base font-medium text-ink-500">/mo</span>
        </p>
      </div>
      {footer && <p className="mt-3 text-center text-xs text-ink-500">{footer}</p>}
    </section>
  );
}
