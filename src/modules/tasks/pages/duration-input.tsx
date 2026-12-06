import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

const num = (s: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(s) || 0)));

/** Hours + minutes boxes (as in the Task Details design). Value in minutes. */
export function DurationInput({
  value,
  onChange,
  id,
  label = "Duration",
  className,
  disabled,
}: {
  value: number;
  onChange: (minutes: number) => void;
  id?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  const h = Math.floor(value / 60);
  const m = value % 60;
  return (
    <div className={cn("flex gap-2", className)}>
      <div className="relative w-20 min-w-0">
        <Input
          id={id}
          type="number"
          min={0}
          max={24}
          aria-label={`${label} hours`}
          disabled={disabled}
          className="pr-7"
          value={h}
          onChange={(e) => onChange(num(e.target.value, 24) * 60 + m)}
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">h</span>
      </div>
      <div className="relative w-20 min-w-0">
        <Input
          type="number"
          min={0}
          max={59}
          step={5}
          aria-label={`${label} minutes`}
          disabled={disabled}
          className="pr-7"
          value={m}
          onChange={(e) => onChange(h * 60 + num(e.target.value, 59))}
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">m</span>
      </div>
    </div>
  );
}
