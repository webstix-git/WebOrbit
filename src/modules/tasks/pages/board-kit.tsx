import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";

/** Drop where the pointer is (not where most of the card overlaps); keyboard drags fall back to overlap. */
const dropAtPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};
import { GripVertical, MoreHorizontal, Star, Timer } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { cn, formatDate, formatShort } from "@/lib/utils";

/** Drag-and-drop area for a board. `onDrop(itemId, targetId)` runs when a card lands on a column. */
export function Board({
  onDrop,
  children,
}: {
  onDrop: (itemId: string, targetId: string) => void;
  children: React.ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  function end(e: DragEndEvent) {
    if (e.over && String(e.over.id) !== String(e.active.data.current?.from ?? ""))
      onDrop(String(e.active.id), String(e.over.id));
  }
  return (
    <DndContext sensors={sensors} collisionDetection={dropAtPointer} onDragEnd={end}>
      {children}
    </DndContext>
  );
}

/** A column cards can be dropped on. */
export function DropColumn({
  id,
  className,
  children,
  disabled,
  testId,
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
  disabled?: boolean;
  testId?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      data-column={testId ?? id}
      className={cn("transition-colors", isOver && "bg-brand-50/70 ring-2 ring-brand-300 ring-inset", className)}
    >
      {children}
    </div>
  );
}

/** Wraps a card so it can be dragged. `from` is the column it sits in (a drop back there does nothing). */
export function Draggable({
  id,
  from,
  disabled,
  children,
}: {
  id: string;
  from: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id, data: { from }, disabled });
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn("touch-none", isDragging && "relative z-30 opacity-90 shadow-lg")}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

/** "Move to…" for people who don't drag (and for keyboard users). */
export function MoveMenu({
  label,
  targets,
  onMove,
}: {
  label: string;
  targets: readonly { id: string; label: string }[];
  onMove: (targetId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div
      ref={ref}
      className="relative"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded p-0.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
        onClick={() => setOpen((o) => !o)}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-6 right-0 z-40 w-44 rounded-lg border border-ink-200 bg-white py-1 shadow-lg"
        >
          {targets.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitem"
              className="block w-full px-3 py-1.5 text-left text-sm text-ink-700 hover:bg-ink-50"
              onClick={() => {
                setOpen(false);
                onMove(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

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
