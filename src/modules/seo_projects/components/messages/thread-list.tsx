import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, ChevronDown, ChevronRight, Lock, MessageSquare, MessagesSquare, Plus, Undo2 } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../../api";
import { when } from "../../data";
import { preview, relTime } from "../../lib/html";
import { messagesApi, type Thread } from "../../messages-api";

/** Where an order's messages live: the admin order page, or the client's project page in the portal. */
export function useMessagePaths(orderId: string) {
  const portal = useLocation().pathname.startsWith("/portal");
  const base = portal ? `/portal/seo_projects/${orderId}` : `/admin/seo_projects/projects/${orderId}`;
  return {
    portal,
    project: base,
    list: base,
    thread: (id: string) => `${base}/messages/${id}`,
    create: `${base}/messages/new`,
  };
}

export const isWebstixStaff = (me: { kind: string; brand_id: string }) =>
  me.kind === "staff" && me.brand_id === "webstix";

/** Unread: something happened after I last opened it (my own new message counts as read). */
export function isUnread(t: Thread, read: string | undefined, me: string) {
  if (!read) return t.author_id !== me;
  return t.last_activity_at > read;
}

interface Row {
  t: Thread;
  unread: boolean;
  /** Replies from others since I last opened it (0 when it is new to me or I have not opened it). */
  fresh: number;
  /** Who spoke last and what they said. */
  last: { name: string; text: string; mine: boolean; context: string };
  /** The client spoke last: someone on our side owes them an answer (staff only). */
  waiting: boolean;
}

/**
 * The project's conversations, one row each: title, who spoke last and what they said, replies and time. Opening a
 * row goes to the conversation page. Newest activity first; unread rows have a dot and a bold title.
 */
export function ThreadList({
  orderId,
  onCount,
  canStart = true,
}: {
  orderId: string;
  onCount?: (n: number) => void;
  /** Offer "Write the first message" when there are none. */
  canStart?: boolean;
  /** @deprecated The page header has New message; kept so callers compile. */
  hideNew?: boolean;
}) {
  const me = useMe();
  const paths = useMessagePaths(orderId);
  const staff = me.kind === "staff";
  const toast = useToast();
  const [showDone, setShowDone] = useState(false);

  const q = useQuery(async () => {
    const threads = await messagesApi.threads(orderId);
    const ids = threads.map((t) => t.id);
    const [reads, comments, members] = await Promise.all([
      messagesApi.reads(ids),
      messagesApi.recentComments(ids),
      api.members(orderId).catch(() => []),
    ]);
    return { threads, reads, comments, members };
  }, [orderId]);
  const reload = q.reload;
  useEffect(() => messagesApi.watch(orderId, () => void reload()), [orderId, reload]);
  const count = q.data?.threads.length;
  useEffect(() => {
    if (count !== undefined) onCount?.(count);
  }, [count, onCount]);

  const rows = useMemo<Row[]>(() => {
    if (!q.data) return [];
    const { threads, reads, comments, members } = q.data;
    const clients = new Set(members.filter((m) => m.kind === "client").map((m) => m.profile_id));
    return threads.map((t) => {
      const top = comments
        .filter((c) => c.thread_id === t.id)
        .reduce<(typeof comments)[number] | null>((a, c) => (!a || c.created_at > a.created_at ? c : a), null);
      const by = top ?? { author_id: t.author_id, author_name: t.author_name, body: t.body };
      const read = reads.get(t.id);
      return {
        t,
        unread: !t.resolved_at && isUnread(t, read, me.id),
        fresh: read
          ? comments.filter((c) => c.thread_id === t.id && c.created_at > read && c.author_id !== me.id).length
          : 0,
        last: {
          name: by.author_name,
          text: preview(by.body, 160),
          mine: by.author_id === me.id,
          // A very short reply ("noted", "completed") says little: show what it answers.
          context: top && preview(by.body, 160).length < 30 ? preview(t.body, 60) : "",
        },
        waiting: staff && !t.resolved_at && clients.has(by.author_id),
      };
    });
  }, [q.data, me.id, staff]);

  async function setDone(t: Thread, done: boolean) {
    try {
      await messagesApi.setDone(t.id, done);
      toast.success(done ? "Marked done. It comes back if someone replies." : "Reopened.");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Card className="px-5 py-8 text-sm text-ink-500">Loading conversations…</Card>;
  if (!rows.length)
    return (
      <Card className="px-5 py-10 text-center">
        <MessagesSquare className="mx-auto mb-3 size-7 text-ink-300" />
        <p className="font-semibold text-ink-900">No conversations yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
          Questions, updates and approvals for this project live here, so nothing gets lost in email.
        </p>
        {canStart && (
          <Link
            to={paths.create}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
          >
            <Plus className="size-4" />
            Write the first message
          </Link>
        )}
      </Card>
    );

  const open = rows.filter((r) => !r.t.resolved_at);
  const done = rows.filter((r) => r.t.resolved_at);
  const list = (items: Row[]) => (
    <ul className="divide-y divide-ink-100">
      {items.map((r) => (
        <ThreadRow
          key={r.t.id}
          r={r}
          to={paths.thread(r.t.id)}
          timezone={me.timezone}
          canMark={staff}
          onDone={(d) => void setDone(r.t, d)}
        />
      ))}
    </ul>
  );

  return (
    <div className="space-y-3">
      {open.length ? (
        <Card className="overflow-hidden">{list(open)}</Card>
      ) : (
        <Card className="px-5 py-8 text-center text-sm text-ink-500">
          <Check className="mx-auto mb-2 size-6 text-emerald-600" />
          Everything is done. A new reply reopens a conversation.
        </Card>
      )}
      {done.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-semibold text-ink-600 hover:text-ink-900"
          >
            <ChevronDown className={cn("size-4 transition-transform", !showDone && "-rotate-90")} />
            Done
            <span className="font-semibold text-ink-400 tabular-nums">{done.length}</span>
          </button>
          {showDone && <Card className="mt-2 overflow-hidden">{list(done)}</Card>}
        </div>
      )}
    </div>
  );
}

function ThreadRow({
  r,
  to,
  timezone,
  canMark,
  onDone,
}: {
  r: Row;
  to: string;
  timezone: string;
  canMark: boolean;
  onDone: (done: boolean) => void;
}) {
  const { t, unread, fresh, last, waiting } = r;
  const replies = t.comment_count;
  const time = relTime(t.last_activity_at, undefined, timezone);
  return (
    <li
      className={cn(
        "group relative",
        t.is_private && "ui-private",
        unread && "ui-unread-row",
        t.resolved_at && "opacity-75",
      )}
    >
      {unread && <span className="absolute inset-y-0 left-0 w-1 bg-brand-600" aria-hidden />}
      <Link
        to={to}
        className="grid grid-cols-[0.75rem_1fr] items-center gap-2.5 py-4 pr-4 pl-3.5 transition-colors group-hover:bg-white/90 focus-visible:bg-white/90 sm:grid-cols-[0.75rem_1fr_auto] sm:gap-3 sm:pr-5"
      >
        <span className="self-start pt-2 sm:self-center sm:pt-0">
          {unread && <span className="block size-2 rounded-full bg-brand-600" aria-label="Unread" />}
        </span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <p className={cn("min-w-0 truncate text-[15px] text-ink-900", unread ? "font-bold" : "font-semibold")}>
              {t.title}
            </p>
            <span className="hidden shrink-0 items-center gap-1.5 sm:flex">
              {unread && <NewChip n={fresh} />}
              {waiting && <WaitingChip />}
              {t.is_private && <PrivateChip />}
            </span>
            <time
              dateTime={t.last_activity_at}
              className={cn("ml-auto shrink-0 text-xs sm:hidden", unread ? "font-bold text-brand-700" : "text-ink-500")}
            >
              {time}
            </time>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-ink-600 sm:truncate">
            <span className="font-semibold text-ink-800">{last.mine ? "You" : last.name}:</span>{" "}
            {last.text || "Shared a file"}
            {last.context && <span className="text-ink-400"> · on “{last.context}”</span>}
          </p>
          {(unread || waiting || t.is_private) && (
            <p className="mt-2 flex gap-1.5 sm:hidden">
              {unread && <NewChip n={fresh} />}
              {waiting && <WaitingChip />}
              {t.is_private && <PrivateChip />}
            </p>
          )}
        </div>
        <div className="hidden items-center gap-4 text-xs text-ink-500 sm:flex">
          <span className="inline-flex w-20 items-center justify-end gap-1 tabular-nums">
            {replies ? (
              <>
                <MessageSquare className="size-3.5" aria-hidden />
                {replies}
                <span className="sr-only"> repl{replies === 1 ? "y" : "ies"}</span>
              </>
            ) : (
              "No replies"
            )}
          </span>
          <time
            dateTime={t.last_activity_at}
            title={when(t.last_activity_at, timezone, true)}
            className={cn(
              "w-20 text-right transition-opacity",
              unread ? "font-bold text-brand-700" : "",
              canMark && "group-hover:opacity-0 group-focus-within:opacity-0",
            )}
          >
            {time}
          </time>
          <ChevronRight
            className="size-4 text-ink-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden
          />
        </div>
      </Link>
      {canMark && (
        <button
          type="button"
          onClick={() => onDone(!t.resolved_at)}
          aria-label={t.resolved_at ? "Reopen" : "Mark done"}
          title={t.resolved_at ? "Reopen this conversation" : "Mark done. It comes back if someone replies."}
          className="absolute top-1/2 right-[3.25rem] z-10 hidden h-8 w-20 -translate-y-1/2 items-center justify-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2 text-xs font-semibold text-ink-700 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-ink-50 focus-visible:opacity-100 sm:inline-flex"
        >
          {t.resolved_at ? <Undo2 className="size-3.5" /> : <Check className="size-3.5" />}
          {t.resolved_at ? "Reopen" : "Done"}
        </button>
      )}
    </li>
  );
}

function NewChip({ n }: { n: number }) {
  return (
    <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white">
      {n > 0 ? `${n} new` : "New"}
    </span>
  );
}

function WaitingChip() {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-amber-800">
      Waiting on us
    </span>
  );
}

function PrivateChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-rose-700">
      <Lock className="size-3" />
      Webstix only
    </span>
  );
}
