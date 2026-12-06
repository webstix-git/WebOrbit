import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 150 -> "2h 30m" */
export function formatShort(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  if (r === 0) return `${h}h`;
  return `${h}h ${r}m`;
}

/** 150 -> "2 Hours 30 Mins" */
export function formatLong(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? "Hour" : "Hours"}`);
  if (r > 0 || h === 0) parts.push(`${r} ${r === 1 ? "Min" : "Mins"}`);
  return parts.join(" ");
}

export function initials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function formatDate(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { month: "short", day: "2-digit", year: "numeric" },
) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-US", opts);
}

/** Whole days from today (local) to a "YYYY-MM-DD" date; negative when past. */
export function daysUntil(isoDate: string): number {
  const today = new Date();
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86_400_000);
}
