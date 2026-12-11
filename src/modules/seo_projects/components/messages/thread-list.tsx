import { PersonAvatar } from "@/platform/auth/avatars";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Lock, MessageSquare, MessagesSquare, Search, X } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Input, Segmented } from "@/components/ui/field";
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

type Show = "all" | "unread" | "reply" | "private";
interface Person {
  id: string;
  name: string;
}
interface Row {
  t: Thread;
  unread: boolean;
  /** Comments from others since I last opened it (null: never opened). */
  fresh: number | null;
  last: { id: string; name: string; text: string; at: string; mine: boolean };
  people: Person[];
  /** The client spoke last: someone on our side owes them an answer. */
  waiting: boolean;
}

/**
 * The Messages tab, read like an inbox: each conversation shows who spoke last and what they said, who is in
 * it, how many replies are new, and (for staff) when the client is waiting on us. Newest activity first.
 */
export function ThreadList({
  orderId,
  onCount,
}: {
  orderId: string;
  onCount?: (n: number) => void;
  /** Kept for callers; starting a message now lives in the list's own prompt. */
  hideNew?: boolean;
}) {
  const me = useMe();
  const paths = useMessagePaths(orderId);
  const staff = me.kind === "staff";
  const webstix = isWebstixStaff(me);
  const [show, setShow] = useState<Show>("all");
  const [term, setTerm] = useState("");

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
      const mine = comments
        .filter((c) => c.thread_id === t.id)
        .toSorted((a, b) => b.created_at.localeCompare(a.created_at)); // newest first
      const read = reads.get(t.id);
      const top = mine[0];
      const people = new Map<string, Person>();
      for (const c of [...mine].toReversed()) people.set(c.author_id, { id: c.author_id, name: c.author_name });
      people.delete(t.author_id);
      const lastId = top?.author_id ?? t.author_id;
      return {
        t,
        unread: isUnread(t, read, me.id),
        fresh: read ? mine.filter((c) => c.created_at > read && c.author_id !== me.id).length : null,
        last: top
          ? {
              id: top.author_id,
              name: top.author_name,
              text: preview(top.body, 140),
              at: top.created_at,
              mine: top.author_id === me.id,
            }
          : {
              id: t.author_id,
              name: t.author_name,
              text: preview(t.body, 140),
              at: t.created_at,
              mine: t.author_id === me.id,
            },
        people: [{ id: t.author_id, name: t.author_name }, ...people.values()],
        waiting: staff && clients.has(lastId),
      };
    });
  }, [q.data, me.id, staff]);

  const counts = {
    all: rows.length,
    unread: rows.filter((r) => r.unread).length,
    reply: rows.filter((r) => r.waiting).length,
    private: rows.filter((r) => r.t.is_private).length,
  };
  const needle = term.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (show === "all" ||
        (show === "unread" && r.unread) ||
        (show === "reply" && r.waiting) ||
        (show === "private" && r.t.is_private)) &&
      (!needle || `${r.t.title} ${preview(r.t.body, 400)} ${r.last.text}`.toLowerCase().includes(needle)),
  );

  if (q.error) return <ErrorNote error={q.error} />;

  const options: { value: Show; label: React.ReactNode }[] = [
    { value: "all", label: <Count label="All" n={counts.all} /> },
    { value: "unread", label: <Count label="Unread" n={counts.unread} /> },
  ];
  if (staff) options.push({ value: "reply", label: <Count label="Needs reply" n={counts.reply} /> });
  if (webstix && counts.private)
    options.push({ value: "private", label: <Count label="Private" n={counts.private} /> });

  return (
    <Card className="overflow-hidden">
      {/* Start a conversation: reads as the place you write, like any team inbox. */}
      <Link
        to={paths.create}
        className="group flex items-center gap-3 border-b border-ink-100 px-5 py-4 hover:bg-ink-50/60"
      >
        <PersonAvatar id={me.id} name={me.display_name || "Me"} size="md" />
        <span className="flex h-10 min-w-0 flex-1 items-center rounded-full border border-ink-200 bg-white px-4 text-sm text-ink-400 transition-colors group-hover:border-brand-300 group-hover:text-ink-500">
          <span className="truncate">Start a new conversation…</span>
        </span>
      </Link>

      {rows.length > 0 && (
        <div className="flex flex-col gap-2 border-b border-ink-100 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <Segmented value={show} onChange={setShow} options={options} className="self-start" />
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search messages"
              aria-label="Search messages"
              className="h-9 !pr-8 !pl-9"
            />
            {term && (
              <button
                type="button"
                onClick={() => setTerm("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-400 hover:text-ink-700"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {!q.data && <p className="px-5 py-8 text-sm text-ink-500">Loading conversations…</p>}

      {q.data && !rows.length && (
        <div className="px-5 py-12 text-center">
          <MessagesSquare className="mx-auto mb-3 size-8 text-ink-300" />
          <p className="font-semibold text-ink-900">No conversations yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
            Questions, updates and approvals for this project live here, so nothing gets lost in email.
          </p>
        </div>
      )}

      {rows.length > 0 && !shown.length && (
        <div className="px-5 py-10 text-center text-sm text-ink-500">
          <MessageSquare className="mx-auto mb-2 size-6 text-ink-300" />
          {needle
            ? `No conversations match “${term.trim()}”.`
            : show === "unread"
              ? "You're all caught up."
              : show === "reply"
                ? "Nobody is waiting on a reply."
                : "No private messages."}
        </div>
      )}

      <ul className="divide-y divide-ink-100">
        {shown.map((r) => (
          <ThreadRow key={r.t.id} r={r} to={paths.thread(r.t.id)} timezone={me.timezone} />
        ))}
      </ul>
    </Card>
  );
}

function Count({ label, n }: { label: string; n: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {label}
      <span className="rounded-full bg-ink-200/70 px-1.5 text-[10px] leading-4 font-semibold text-ink-600 tabular-nums">
        {n}
      </span>
    </span>
  );
}

function ThreadRow({ r, to, timezone }: { r: Row; to: string; timezone: string }) {
  const { t, unread, fresh, last, people, waiting } = r;
  const replies = t.comment_count;
  const extra = people.length - 4;
  return (
    <li className={cn("relative", t.is_private && "ui-private")}>
      {unread && <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-brand-600" aria-hidden />}
      <Link to={to} className="flex gap-3.5 px-5 py-4 transition-colors hover:bg-ink-50/70">
        <PersonAvatar id={last.id} name={last.name || "?"} size="md" className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <p
              className={cn("min-w-0 flex-1 truncate text-[15px] text-ink-900", unread ? "font-bold" : "font-semibold")}
            >
              {unread && <span className="sr-only">Unread: </span>}
              {t.title}
            </p>
            <time
              dateTime={t.last_activity_at}
              title={when(t.last_activity_at, timezone, true)}
              className={cn("shrink-0 text-xs tabular-nums", unread ? "font-semibold text-brand-700" : "text-ink-500")}
            >
              {relTime(t.last_activity_at, undefined, timezone)}
            </time>
          </div>

          <p className={cn("mt-1 line-clamp-2 text-sm sm:line-clamp-1", unread ? "text-ink-800" : "text-ink-600")}>
            <span className="font-medium text-ink-900">{last.mine ? "You" : last.name}</span>
            {replies > 0 ? ": " : " started this: "}
            {last.text || "Shared a file"}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-500">
            <span className="flex items-center" title={people.map((p) => p.name).join(", ")}>
              <span className="flex -space-x-1">
                {people.slice(0, 4).map((p) => (
                  <PersonAvatar
                    key={p.id}
                    id={p.id}
                    name={p.name || "?"}
                    size="sm"
                    className="!h-6 !w-6 !text-[9px] ring-2 ring-white"
                  />
                ))}
              </span>
              {extra > 0 && <span className="ml-1.5 font-medium text-ink-600">+{extra}</span>}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-3.5" />
              {replies ? `${replies} repl${replies === 1 ? "y" : "ies"}` : "No replies yet"}
            </span>
            <span className="hidden truncate sm:inline">
              Started by {t.author_name}
              {t.author_company && `, ${t.author_company}`}
            </span>
            <span className="ml-auto flex items-center gap-1.5">
              {t.is_private && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-700">
                  <Lock className="size-3" />
                  Webstix only
                </span>
              )}
              {waiting && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">Needs reply</span>
              )}
              {unread && (
                <span className="rounded-full bg-brand-600 px-2 py-0.5 font-semibold text-white">
                  {fresh ? `${fresh} new` : "New"}
                </span>
              )}
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
