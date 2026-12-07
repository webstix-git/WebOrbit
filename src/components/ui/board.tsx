/** Drag-and-drop board parts (Tasks plan/work boards, Projects status board). */
import { useEffect, useRef, useState } from "react";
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
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/** Drop where the pointer is (not where most of the card overlaps); keyboard drags fall back to overlap. */
const dropAtPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};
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
