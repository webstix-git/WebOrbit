import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/platform/auth/session";
import { prefetchTask } from "./task-page-data";
import { GripVertical, Star, Timer } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { cn, formatDate, formatShort } from "@/lib/utils";

export { Board, Draggable, DropColumn, MoveMenu } from "@/components/ui/board";

/** The card shown on both boards. */
export function TaskCard({
  id,
  code,
  name,
  link,
  priority,
  dueOn,
  today,
  planned,
  actual,
  runningSince,
  people,
  menu,
  compact,
  onClick,
}: {
  id: string;
  code: string;
  name: string;
  link?: string;
  priority?: boolean;
  dueOn?: string | null;
  today?: string;
  planned?: number;
  actual?: number;
  runningSince?: string | null;
  people?: string[];
  menu?: React.ReactNode;
  compact?: boolean;
  onClick?: () => void;
}) {
  const { me } = useAuth();
  const late = dueOn && today && dueOn < today;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!runningSince) return;
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [runningSince]);
  const running = runningSince ? Math.max(0, Math.floor((now - new Date(runningSince).getTime()) / 60_000)) : null;
  return (
    <div
      data-card={name}
      className={cn(
        "group rounded-lg border bg-white p-2.5 text-sm shadow-[0_1px_2px_rgba(35,31,32,0.05)]",
        running !== null ? "border-emerald-300 ring-1 ring-emerald-200" : "border-ink-200",
        onClick && "cursor-pointer hover:border-ink-300",
      )}
      onClick={(e) => {
        if (onClick && !(e.target as HTMLElement).closest("a,button,[role=menu]")) onClick();
      }}
    >
      <div className="flex items-start gap-1.5">
        {!compact && <GripVertical className="mt-0.5 size-3.5 shrink-0 text-ink-300" aria-hidden />}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-400">
            <span className="font-mono">{code}</span>
            {priority && <Star className="size-3 fill-amber-400 text-amber-500" aria-label="Priority" />}
            {dueOn && !compact && (
              <span className={cn(late && "font-medium text-brand-700")}>
                {late ? "late · " : "due "}
                {formatDate(dueOn, { month: "short", day: "numeric" })}
              </span>
            )}
          </div>
          <Link
            to={`/admin/tasks/${id}`}
            className={cn("block font-medium text-ink-900 hover:underline", compact ? "truncate" : "line-clamp-2")}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseEnter={() => me && prefetchTask(me.id, id)}
          >
            {name}
          </Link>
          {link && !compact && <p className="truncate text-xs text-ink-500">{link}</p>}
        </div>
        {menu}
      </div>
      {(planned !== undefined || actual !== undefined || running !== null || (people && people.length > 0)) && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-500">
          <span className="flex items-center gap-2 tabular-nums">
            {planned !== undefined && <span title="Planned">{formatShort(planned)} plan</span>}
            {actual !== undefined && actual > 0 && <span title="Logged">· {formatShort(actual)} done</span>}
            {running !== null && (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700" data-running>
                <Timer className="size-3 animate-pulse" /> {formatShort(running)}
              </span>
            )}
          </span>
          {people && people.length > 0 && !compact && (
            <span className="flex -space-x-1.5">
              {people.slice(0, 3).map((p) => (
                <Avatar key={p} name={p} size="sm" className="size-5 text-[8px] ring-2 ring-white" />
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Planned / capacity bar used in column headers and team rows. */
export function LoadBar({ planned, actual, capacity }: { planned: number; actual?: number; capacity: number }) {
  const over = planned > capacity;
  const pct = capacity > 0 ? Math.min((planned / capacity) * 100, 100) : 0;
  const donePct = capacity > 0 && actual ? Math.min((actual / capacity) * 100, 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-[11px] tabular-nums">
        <span className={cn(over ? "font-semibold text-brand-700" : "text-ink-600")} data-load>
          {formatShort(planned)} / {formatShort(capacity)}
        </span>
        {actual !== undefined && <span className="text-ink-500">{formatShort(actual)} logged</span>}
      </div>
      <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100" data-over={over || undefined}>
        <div
          className={cn("absolute inset-y-0 left-0", over ? "bg-brand-600" : "bg-sky-500")}
          style={{ width: `${pct}%` }}
        />
        {donePct > 0 && <div className="absolute inset-y-0 left-0 bg-emerald-500" style={{ width: `${donePct}%` }} />}
      </div>
    </div>
  );
}
