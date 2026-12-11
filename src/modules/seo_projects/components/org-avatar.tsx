import { cn, initials } from "@/lib/utils";

// Brand navy, gold and green, picked from the name so a client keeps its colour everywhere.
const tones = ["ui-org-0 bg-brand-600", "ui-org-1 bg-amber-600", "ui-org-2 bg-emerald-700"];

/** A client company's initials in a rounded square (lists, client picker, activity). */
export function OrgAvatar({ name, className }: { name: string; className?: string }) {
  const i = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % tones.length;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "ui-org-avatar inline-grid size-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white",
        tones[i],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
