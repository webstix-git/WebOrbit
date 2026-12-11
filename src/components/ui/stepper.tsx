import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Wizard steps (MWF kit Stepper): done = green tick (click to go back), current = brand, upcoming = outline.
 * Steps after the current one can't be clicked.
 */
export function Stepper({
  steps,
  current,
  onStep,
  className,
}: {
  steps: readonly string[];
  current: number;
  onStep?: (index: number) => void;
  className?: string;
}) {
  return (
    <ol className={cn("flex flex-wrap items-center gap-x-2 gap-y-3", className)} aria-label="Steps">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && (
              <span
                className={cn("hidden h-0.5 w-6 rounded sm:block", done || active ? "bg-brand-300" : "bg-ink-200")}
              />
            )}
            <button
              type="button"
              disabled={!done || !onStep}
              onClick={() => onStep?.(i)}
              aria-current={active ? "step" : undefined}
              className="flex items-center gap-2 rounded-full disabled:cursor-default"
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-xs font-semibold",
                  done && "bg-emerald-600 text-white",
                  active && "bg-brand-600 text-white shadow-sm",
                  !done && !active && "bg-white text-ink-500 ring-1 ring-ink-200",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cn("text-sm", active ? "font-semibold text-ink-900" : "text-ink-600")}>{label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
