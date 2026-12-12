import { useState } from "react";
import { cn, initials } from "@/lib/utils";

const palette = [
  "bg-brand-600 text-white",
  "bg-ink-800 text-white",
  "bg-sky-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-500 text-white",
  "bg-violet-600 text-white",
];

/** A person's picture, or their initials in a colour picked from the name when there is none (or it fails to load). */
export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string;
  /** Picture URL (people: use PersonAvatar from platform/auth/avatars, which finds it by profile id). */
  src?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const idx = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length;
  if (src && broken !== src)
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setBroken(src)}
        className={cn(
          "ui-avatar inline-block shrink-0 rounded-full bg-ink-100 object-cover",
          size === "sm" && "h-7 w-7",
          size === "md" && "h-9 w-9",
          size === "lg" && "h-12 w-12",
          className,
        )}
      />
    );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "ui-avatar inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        size === "sm" && "h-7 w-7 text-[10px]",
        size === "md" && "h-9 w-9 text-xs",
        size === "lg" && "h-12 w-12 text-sm",
        palette[idx],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
