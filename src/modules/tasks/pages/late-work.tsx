import { useState } from "react";
import { Moon, Plus, Trash2, X } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatShort } from "@/lib/utils";
import { api, type LateDraft, type LateSession, type Person, type Task } from "../api";
import { elapsedMinutes, todayIn } from "../lib";
import { DurationInput } from "./duration-input";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const overdue = (s: LateSession, now = Date.now()) =>
  s.status === "active" && elapsedMinutes(s.started_at, now) > s.estimated_minutes;

/** Late-working sessions (old app's late_working_*). Emails come with P3. */
export function LateWork({ tasks, people }: { tasks: Task[]; people: Person[] }) {
  const { me } = useAuth();
  const q = useQuery(() => api.lateSessions(), [], { key: `tasks:late:${me!.id}` });
  const [open, setOpen] = useState<"start" | string | null>(null);
  const sessions = q.data ?? [];
  const mine = sessions.find((s) => s.profile_id === me!.id && s.status === "active");
  const name = new Map(people.map((p) => [p.id, p.name]));
  const selected = sessions.find((s) => s.id === open);

  const columns: Column<LateSession>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (s) => s.started_at,
      className: "whitespace-nowrap",
      render: (s) => formatDate(s.work_date),
    },
    {
      key: "who",
      header: "Person",
      sortValue: (s) => name.get(s.profile_id),
      render: (s) => name.get(s.profile_id) ?? "Former staff",
    },
    {
      key: "estimate",
      header: "Estimate",
      align: "right",
      sortValue: (s) => s.estimated_minutes,
      render: (s) => formatShort(s.estimated_minutes),
    },
    {
      key: "spent",
      header: "Spent",
      align: "right",
      sortValue: (s) => spent(s),
      render: (s) => formatShort(spent(s)),
    },
    {
      key: "items",
      header: "Checklist",
      render: (s) => `${s.late_work_items.filter((i) => i.done).length} / ${s.late_work_items.length}`,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: (s) =>
        s.status === "completed" ? (
          <Badge tone="green">Finished</Badge>
        ) : overdue(s) ? (
          <Badge tone="brand">Over estimate</Badge>
        ) : (
          <Badge tone="blue">Working</Badge>
        ),
    },
  ];

  return (
    <div>
      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-900 text-white">
            <Moon className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium text-ink-900">
              {mine
                ? `You are working late · ${formatShort(spent(mine))} of ${formatShort(mine.estimated_minutes)}`
                : "Working late tonight?"}
            </p>
            <p className="text-xs text-ink-500">
              {mine
                ? "Tick items as you go and end the session with a short note."
                : "Start a session with an estimate and a checklist. Your manager can see it."}
            </p>
          </div>
        </div>
        {mine ? (
          <Button onClick={() => setOpen(mine.id)}>Open my session</Button>
        ) : (
          <Button onClick={() => setOpen("start")}>
            <Plus /> Start late work
          </Button>
        )}
      </Card>
      <DataTable
        rows={sessions}
        columns={columns}
        rowKey={(s) => s.id}
        searchText={(s) =>
          `${name.get(s.profile_id) ?? ""} ${s.note ?? ""} ${s.late_work_items.map((i) => i.title).join(" ")}`
        }
        searchPlaceholder="Search person, note or item"
        filters={[
          {
            key: "lw_status",
            label: "Status",
            options: [
              { value: "active", label: "Working" },
              { value: "overdue", label: "Over estimate" },
              { value: "completed", label: "Finished" },
            ],
            match: (s, v) => (v === "overdue" ? overdue(s) : s.status === v),
          },
          {
            key: "lw_person",
            label: "Person",
            options: people.map((p) => ({ value: p.id, label: p.name })),
            match: (s, v) => s.profile_id === v,
          },
        ]}
        defaultSort={{ key: "date", dir: "desc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No late-work sessions yet."
        onRowClick={(s) => setOpen(s.id)}
      />
      {open === "start" && (
        <StartSheet
          tasks={tasks.filter(
            (t) =>
              t.status !== "completed" &&
              (t.owner_id === me!.id || t.task_assignees.some((a) => a.profile_id === me!.id)),
          )}
          onClose={() => setOpen(null)}
          reload={q.reload}
        />
      )}
      {selected && (
        <SessionSheet
          session={selected}
          who={name.get(selected.profile_id) ?? "Former staff"}
          mine={selected.profile_id === me!.id}
          tasks={tasks}
          onClose={() => setOpen(null)}
          reload={q.reload}
        />
      )}
    </div>
  );
}

function spent(s: LateSession) {
  const end = s.ended_at ? new Date(s.ended_at).getTime() : Date.now();
  return elapsedMinutes(s.started_at, end);
}

function StartSheet({ tasks, onClose, reload }: { tasks: Task[]; onClose: () => void; reload: () => Promise<void> }) {
  const { me } = useAuth();
  const toast = useToast();
  const [estimate, setEstimate] = useState(60);
  const [note, setNote] = useState("");
  const [items, setItems] = useState<LateDraft[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const free = tasks.filter((t) => !items.some((i) => i.task_id === t.id));

  async function start() {
    if (estimate < 1) return toast.error("Give an estimate.");
    setBusy(true);
    try {
      await api.startLate(
        { work_date: todayIn(me!.timezone), estimated_minutes: estimate, note: note.trim() || null },
        items,
      );
      toast.success(`Late work started (${formatShort(estimate)}).`);
      onClose();
      await reload();
    } catch (e) {
      toast.error(errText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="Start late work"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void start()}>
            Start session
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <FormField label="How long do you expect to work?">
          <DurationInput label="Estimate" value={estimate} onChange={setEstimate} />
        </FormField>
        <FormField label="Why (optional)" htmlFor="lw-note">
          <Textarea id="lw-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormField label="Checklist">
          <div className="space-y-2">
            {items.map((i, idx) => (
              <div
                key={`${i.title}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm"
              >
                <span>{i.title}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${i.title}`}
                  onClick={() => setItems(items.filter((_, j) => j !== idx))}
                >
                  <X />
                </Button>
              </div>
            ))}
            {free.length > 0 && (
              <Combobox
                aria-label="Add one of my tasks"
                placeholder="Add one of my tasks…"
                options={free.map((t) => ({ value: t.id, label: t.name, hint: t.code }))}
                value=""
                onChange={(id) => {
                  const t = tasks.find((x) => x.id === id);
                  if (t) setItems([...items, { title: t.name, task_id: t.id }]);
                }}
              />
            )}
            <div className="flex gap-2">
              <Input
                aria-label="Checklist item"
                placeholder="Or type an item"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && text.trim()) {
                    setItems([...items, { title: text.trim(), task_id: null }]);
                    setText("");
                  }
                }}
              />
              <Button
                variant="outline"
                disabled={!text.trim()}
                onClick={() => {
                  setItems([...items, { title: text.trim(), task_id: null }]);
                  setText("");
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </FormField>
      </div>
    </Sheet>
  );
}

function SessionSheet({
  session,
  who,
  mine,
  tasks,
  onClose,
  reload,
}: {
  session: LateSession;
  who: string;
  mine: boolean;
  tasks: Task[];
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [closing, setClosing] = useState("");
  const [busy, setBusy] = useState(false);
  const active = session.status === "active";
  const code = new Map(tasks.map((t) => [t.id, t.code]));

  async function run(p: Promise<void>, message: string, close = false) {
    setBusy(true);
    try {
      await p;
      toast.success(message);
      if (close) onClose();
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    const ok = await confirm({
      title: "Delete this late-work session?",
      message: "The session and its checklist are removed.",
      confirmLabel: "Delete session",
    });
    if (ok) await run(api.removeLate(session.id), "Late-work session deleted.", true);
  }

  return (
    <Sheet
      title={`${who} · ${formatDate(session.work_date)}`}
      onClose={onClose}
      footer={
        mine && (
          <div className="flex justify-between gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void remove()}>
              <Trash2 /> Delete
            </Button>
            {active && (
              <Button
                disabled={busy}
                onClick={() => void run(api.endLate(session.id, closing.trim() || null), "Late work finished.", true)}
              >
                End session
              </Button>
            )}
          </div>
        )
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-ink-600">
          Estimate {formatShort(session.estimated_minutes)} · spent {formatShort(spent(session))}
          {overdue(session) && (
            <Badge tone="brand" className="ml-2">
              Over estimate
            </Badge>
          )}
        </p>
        {session.note && <p className="whitespace-pre-line text-ink-800">{session.note}</p>}
        <ul className="space-y-2">
          {session.late_work_items
            .toSorted((a, b) => a.position - b.position)
            .map((i) => (
              <li key={i.id} className="rounded-lg bg-ink-50 px-3 py-2">
                <Switch
                  checked={i.done}
                  disabled={!mine || !active || busy}
                  onChange={(on) => void run(api.tickLate(i.id, on), on ? "Item done." : "Item reopened.")}
                  label={
                    <span>
                      {i.title}
                      {i.task_id && code.get(i.task_id) && (
                        <span className="ml-2 font-mono text-xs text-ink-400">{code.get(i.task_id)}</span>
                      )}
                    </span>
                  }
                />
              </li>
            ))}
          {session.late_work_items.length === 0 && <li className="text-ink-500">No checklist.</li>}
        </ul>
        {mine && active && (
          <FormField label="Closing note" htmlFor="lw-closing" hint="What got done, anything left for tomorrow.">
            <Textarea id="lw-closing" rows={3} value={closing} onChange={(e) => setClosing(e.target.value)} />
          </FormField>
        )}
        {session.closing_note && (
          <div>
            <p className="text-xs font-medium text-ink-500">Closing note</p>
            <p className="mt-1 whitespace-pre-line text-ink-800">{session.closing_note}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
