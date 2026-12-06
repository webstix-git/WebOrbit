import { cn } from "@/lib/utils";

/** Radio buttons (UI standard 6). For 2–3 short choices inline, Segmented is the compact form. */
export function RadioGroup<T extends string>({
  name,
  value,
  onChange,
  options,
  className,
  inline = true,
  disabled,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: React.ReactNode; hint?: string }[];
  className?: string;
  inline?: boolean;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" className={cn("flex gap-x-5 gap-y-2", inline ? "flex-wrap" : "flex-col", className)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex cursor-pointer items-start gap-2 text-sm text-ink-800",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            disabled={disabled}
            onChange={() => onChange(o.value)}
            className="mt-0.5 size-4 accent-brand-600"
          />
          <span>
            {o.label}
            {o.hint && <span className="block text-xs text-ink-500">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
