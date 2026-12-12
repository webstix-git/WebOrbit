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
  stretch,
  className,
}: {
  steps: readonly string[];
  current: number;
  onStep?: (index: number) => void;
  /** Fill the width: the lines between steps grow (a stepper on its own row). */
  stretch?: boolean;
  className?: string;
}) {
  return (
    <ol
      className={cn("flex items-center gap-x-2 gap-y-3", stretch ? "w-full" : "flex-wrap", className)}
      aria-label="Steps"
    >
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className={cn("flex items-center gap-2", stretch && i > 0 && "flex-1")}>
            {i > 0 && (
              <span
                className={cn(
                  "h-0.5 rounded",
                  stretch ? "mx-2 block min-w-4 flex-1" : "hidden w-6 sm:block",
                  done || active ? "bg-emerald-600" : "bg-ink-200",
                )}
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
                  "ui-step-dot flex size-8 items-center justify-center rounded-full text-xs font-semibold",
                  done && "ui-step-done bg-emerald-600 text-white",
                  active && "ui-step-current bg-brand-600 text-white shadow-sm",
                  !done && !active && "ui-step-todo bg-white text-ink-500 ring-1 ring-ink-200",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span
                className={cn(
                  "ui-step-label text-sm whitespace-nowrap",
                  active ? "font-semibold text-ink-900" : "text-ink-600",
                  stretch && "hidden sm:inline",
                )}
              >
                {label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
