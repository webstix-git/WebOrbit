import { cn } from "@/lib/utils";
import { Label } from "./field";

/** Label + control + optional hint, for forms. */
export function FormField({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {htmlFor ? (
        <Label htmlFor={htmlFor}>{label}</Label>
      ) : (
        <p className="ui-label mb-1.5 text-xs font-medium text-ink-700">{label}</p>
      )}
      {children}
      {hint && <div className="text-xs text-ink-500">{hint}</div>}
    </div>
  );
}
