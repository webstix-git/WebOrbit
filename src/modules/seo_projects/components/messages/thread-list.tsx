import { PersonAvatar } from "@/platform/auth/avatars";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { MessageSquare, Plus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { when } from "../../data";
import { preview } from "../../lib/html";
import { messagesApi, type Thread } from "../../messages-api";
import { PrivateBadge } from "./parts";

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

/** The Messages tab: newest activity first, unread marked, private ones tinted (Webstix only ever gets those). */
export function ThreadList({
  orderId,
  onCount,
  hideNew,
}: {
  orderId: string;
  onCount?: (n: number) => void;
  /** The page header already has New message. */
  hideNew?: boolean;
}) {
  const me = useMe();
  const paths = useMessagePaths(orderId);
  const q = useQuery(async () => {
    const threads = await messagesApi.threads(orderId);
    return { threads, reads: await messagesApi.reads(threads.map((t) => t.id)) };
  }, [orderId]);
  const reload = q.reload;
  useEffect(() => messagesApi.watch(orderId, () => void reload()), [orderId, reload]);
  const count = q.data?.threads.length;
  useEffect(() => {
    if (count !== undefined) onCount?.(count);
  }, [count, onCount]);

  if (q.error) return <ErrorNote error={q.error} />;
  const threads = q.data?.threads ?? [];
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-3">
        <p className="text-sm text-ink-600">
          {q.data ? `${threads.length} message${threads.length === 1 ? "" : "s"}` : "Loading…"}
        </p>
        {!hideNew && (
          <LinkButton to={paths.create} size="sm">
            <Plus />
            New message
          </LinkButton>
        )}
      </div>
      {q.data && !threads.length && (
        <div className="px-5 py-10 text-center text-sm text-ink-500">
          <MessageSquare className="mx-auto mb-2 size-6 text-ink-300" />
          No messages yet. Start one with <span className="font-medium text-ink-700">New message</span>.
        </div>
      )}
      <ul className="divide-y divide-ink-100">
        {threads.map((t) => {
          const unread = isUnread(t, q.data?.reads.get(t.id), me.id);
          return (
            <li key={t.id} className={cn(t.is_private && "ui-private")}>
              <Link to={paths.thread(t.id)} className="flex gap-3 px-5 py-4 hover:bg-ink-50/70">
                <PersonAvatar id={t.author_id} name={t.author_name || "?"} size="md" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {unread && <span className="size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                    <p className={cn("min-w-0 truncate text-sm text-ink-900", unread ? "font-bold" : "font-semibold")}>
                      {t.title}
                    </p>
                    {t.is_private && <PrivateBadge />}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-sm text-ink-600">{preview(t.body) || "No text"}</p>
                  <p className="mt-1 text-xs text-ink-500">
                    {t.author_name}
                    {t.author_company && ` · ${t.author_company}`} · {when(t.last_activity_at, me.timezone, true)}
                    {t.comment_count > 0 && ` · ${t.comment_count} comment${t.comment_count === 1 ? "" : "s"}`}
                  </p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
