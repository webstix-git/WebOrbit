import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import { safeFileName } from "./lib/html";
import { sanitize } from "./lib/sanitize";

/**
 * Messages on an SEO order (migration 202612110002). Reading goes through RLS (private messages never reach
 * Midwest staff or clients); posting goes through RPCs that keep subscriptions, counts and the email outbox right.
 */
export interface Thread {
  id: string;
  order_id: string;
  brand_id: string;
  title: string;
  body: string;
  is_private: boolean;
  author_id: string;
  author_name: string;
  author_company: string;
  last_activity_at: string;
  comment_count: number;
  edited_at: string | null;
  /** Set when staff marked the conversation done; a new comment clears it. */
  resolved_at: string | null;
  created_at: string;
}
export interface Comment {
  id: string;
  /** The comment this one answers (always a top-level comment: replies are one level deep). */
  parent_id: string | null;
  body: string;
  author_id: string;
  author_name: string;
  author_company: string;
  edited_at: string | null;
  created_at: string;
}
/** Reactions people can leave on a message or comment. Keys are stored; the emoji is only for the screen. */
export const REACTIONS = [
  { key: "thumbs_up", emoji: "👍", label: "Thumbs up" },
  { key: "check", emoji: "✅", label: "Done" },
  { key: "eyes", emoji: "👀", label: "Looking at it" },
  { key: "heart", emoji: "❤️", label: "Love it" },
  { key: "party", emoji: "🎉", label: "Celebrate" },
  { key: "pray", emoji: "🙏", label: "Thank you" },
] as const;
export type ReactionKey = (typeof REACTIONS)[number]["key"];
export interface Reaction {
  id: string;
  comment_id: string | null;
  profile_id: string;
  display_name: string;
  company: string;
  emoji: ReactionKey;
}
export interface ThreadFile {
  id: string;
  comment_id: string | null;
  path: string;
  name: string;
  size_bytes: number;
  mime: string;
  uploaded_by: string;
  created_at: string;
}
export interface Subscriber {
  profile_id: string;
  display_name: string;
  company: string;
}
export interface ClientOption {
  contact_id: string;
  name: string;
  email: string | null;
  profile_id: string | null;
  invited: boolean | null;
}
export interface ActivityItem {
  kind: "message" | "comment" | "file";
  id: string;
  at: string;
  who: string;
  company: string;
  text: string;
  thread_id: string;
  thread_title: string;
  is_private: boolean;
  order_id: string;
  order_code: string;
  order_name: string;
}

const BUCKET = "seo-messages";
const THREAD_COLS =
  "id, order_id, brand_id, title, body, is_private, author_id, author_name, author_company, last_activity_at, comment_count, edited_at, resolved_at, created_at";
const rpc = async <T>(fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/** "Read" saves still on their way: the thread list waits for them, so going back never shows a stale dot. */
const savingReads = new Set<Promise<unknown>>();

export const messagesApi = {
  threads: (orderId: string) =>
    supabase
      .from("seo_threads")
      .select(THREAD_COLS)
      .eq("order_id", orderId)
      .order("last_activity_at", { ascending: false })
      .then(unwrap) as Promise<Thread[]>,
  /** null when it does not exist or I may not see it (private, or another client's). */
  thread: async (id: string) =>
    unwrap(await supabase.from("seo_threads").select(THREAD_COLS).eq("id", id).maybeSingle()) as Thread | null,
  /** When I last opened each message (own rows only). */
  reads: async (threadIds: string[]) => {
    if (!threadIds.length) return new Map<string, string>();
    await Promise.allSettled(savingReads); // a message just opened counts as read in the list
    const rows = unwrap(
      await supabase.from("seo_thread_reads").select("thread_id, last_read_at").in("thread_id", threadIds),
    ) as { thread_id: string; last_read_at: string }[];
    return new Map(rows.map((r) => [r.thread_id, r.last_read_at]));
  },
  /** Every comment's author and time on these messages, newest first: for the list's last reply, people and new counts. */
  recentComments: async (threadIds: string[]) =>
    threadIds.length
      ? ((await supabase
          .from("seo_thread_comments")
          .select("id, thread_id, body, author_id, author_name, author_company, created_at")
          .in("thread_id", threadIds)
          .order("created_at", { ascending: false })
          .limit(1000)
          .then(unwrap)) as (Omit<Comment, "parent_id" | "edited_at"> & { thread_id: string })[])
      : [],
  comments: (threadId: string) =>
    supabase
      .from("seo_thread_comments")
      .select("id, parent_id, body, author_id, author_name, author_company, edited_at, created_at")
      .eq("thread_id", threadId)
      .order("created_at")
      .then(unwrap) as Promise<Comment[]>,
  files: (threadId: string) =>
    supabase
      .from("seo_thread_files")
      .select("id, comment_id, path, name, size_bytes, mime, uploaded_by, created_at")
      .eq("thread_id", threadId)
      .order("created_at")
      .then(unwrap) as Promise<ThreadFile[]>,
  subscribers: (threadId: string) =>
    supabase
      .from("seo_thread_subscribers")
      .select("profile_id, display_name, company")
      .eq("thread_id", threadId)
      .order("display_name")
      .then(unwrap) as Promise<Subscriber[]>,

  postThread: (p: { order_id: string; title: string; body: string; is_private: boolean; notify: string[] }) =>
    rpc<string>("seo_post_thread", {
      p_order: p.order_id,
      p_title: p.title,
      p_body: sanitize(p.body),
      p_private: p.is_private,
      p_notify: p.notify,
    }),
  reactions: (threadId: string) =>
    supabase
      .from("seo_thread_reactions")
      .select("id, comment_id, profile_id, display_name, company, emoji")
      .eq("thread_id", threadId)
      .order("created_at")
      .then(unwrap) as Promise<Reaction[]>,
  /** Add or take back my reaction; true when it is now on. */
  toggleReaction: (threadId: string, commentId: string | null, emoji: ReactionKey) =>
    rpc<boolean>("seo_toggle_reaction", { p_thread: threadId, p_comment: commentId, p_emoji: emoji }),
  /** A comment, or a reply to `parent`. The people in `mentions` are subscribed and told (server checks who may). */
  postComment: (threadId: string, body: string, parent?: string | null, mentions?: string[]) =>
    rpc<string>("seo_post_comment", {
      p_thread: threadId,
      p_body: sanitize(body),
      ...(parent ? { p_parent: parent } : {}),
      ...(mentions?.length ? { p_mentions: mentions } : {}),
    }),
  editThread: async (id: string, title: string, body: string) =>
    unwrap(
      await supabase
        .from("seo_threads")
        .update({ title, body: sanitize(body), edited_at: new Date().toISOString() })
        .eq("id", id)
        .select("id"),
    ),
  editComment: async (id: string, body: string) =>
    unwrap(
      await supabase
        .from("seo_thread_comments")
        .update({ body: sanitize(body), edited_at: new Date().toISOString() })
        .eq("id", id)
        .select("id"),
    ),
  deleteThread: (id: string) => rpc<null>("seo_delete_thread", { p_thread: id }),
  deleteComment: (id: string) => rpc<null>("seo_delete_comment", { p_comment: id }),
  setDone: (id: string, done: boolean) => rpc<null>("seo_set_thread_done", { p_thread: id, p_done: done }),
  markRead: (id: string) => {
    const p = rpc<null>("seo_mark_read", { p_thread: id });
    savingReads.add(p);
    void p.finally(() => savingReads.delete(p)).catch(() => undefined);
    return p;
  },
  subscribe: (threadId: string, people: string[]) =>
    rpc<null>("seo_subscribe", { p_thread: threadId, p_people: people }),
  subscribeMe: async (threadId: string, me: string) =>
    unwrap(
      await supabase.from("seo_thread_subscribers").insert({ thread_id: threadId, profile_id: me }).select("thread_id"),
    ),
  unsubscribeMe: async (threadId: string, me: string) =>
    unwrap(
      await supabase
        .from("seo_thread_subscribers")
        .delete()
        .eq("thread_id", threadId)
        .eq("profile_id", me)
        .select("thread_id"),
    ),

  /** Upload files to a message (or one of its comments): storage first, then the row that lists them. */
  attach: async (t: Pick<Thread, "id" | "order_id" | "brand_id">, commentId: string | null, files: File[]) => {
    for (const f of files) {
      const path = `${t.brand_id}/${t.order_id}/${t.id}/${crypto.randomUUID()}-${safeFileName(f.name)}`;
      const up = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined });
      if (up.error) throw new Error(`${f.name}: ${up.error.message}`);
      unwrap(
        await supabase
          .from("seo_thread_files")
          .insert({
            thread_id: t.id,
            comment_id: commentId,
            path,
            name: f.name,
            size_bytes: f.size,
            mime: f.type,
          })
          .select("id"),
      );
    }
  },
  fileUrl: async (f: Pick<ThreadFile, "path" | "name">) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 600, { download: f.name });
    if (error) throw new Error(error.message);
    return data.signedUrl;
  },
  deleteFile: async (f: ThreadFile) => {
    unwrap(await supabase.from("seo_thread_files").delete().eq("id", f.id).select("id"));
    await supabase.storage.from(BUCKET).remove([f.path]);
  },

  clientOptions: (orderId: string) => rpc<ClientOption[]>("seo_order_client_options", { p_order: orderId }),
  /** Invite a client contact to the portal and put them on the order (Edge Function seo-invite-client). */
  inviteClient: async (orderId: string, contactId: string) => {
    const { data, error } = await supabase.functions.invoke("seo-invite-client", {
      body: { order_id: orderId, contact_id: contactId, redirect_to: `${window.location.origin}/set-password` },
    });
    if (error) {
      const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
      throw new Error(detail?.error ?? error.message);
    }
    return data as { id: string };
  },

  /** Newest messages, comments and files across the orders I can see (RLS decides which). */
  activity: async (limit = 60): Promise<ActivityItem[]> => {
    const ORDER = "seo_orders(code, name)";
    const [threads, comments, files] = await Promise.all([
      supabase
        .from("seo_threads")
        .select(`id, order_id, title, body, is_private, author_name, author_company, created_at, ${ORDER}`)
        .order("created_at", { ascending: false })
        .limit(limit)
        .then(unwrap),
      supabase
        .from("seo_thread_comments")
        .select(
          `id, thread_id, order_id, body, author_name, author_company, created_at, seo_threads(title, is_private), ${ORDER}`,
        )
        .order("created_at", { ascending: false })
        .limit(limit)
        .then(unwrap),
      supabase
        .from("seo_thread_files")
        .select(`id, thread_id, order_id, name, uploaded_by, created_at, seo_threads(title, is_private), ${ORDER}`)
        .order("created_at", { ascending: false })
        .limit(limit)
        .then(unwrap),
    ]);
    // Embedded parents are single rows (many-to-one); the untyped client cannot know that.
    type O = { order_id: string; created_at: string; seo_orders: { code: string; name: string } | null };
    type T = { thread_id: string; seo_threads: { title: string; is_private: boolean } | null };
    type ThreadRow = O & {
      id: string;
      title: string;
      is_private: boolean;
      author_name: string;
      author_company: string;
    };
    type CommentRow = O & T & { id: string; author_name: string; author_company: string };
    type FileRow = O & T & { id: string; name: string };
    const items: ActivityItem[] = [
      ...(threads as unknown as ThreadRow[]).map((t) => ({
        kind: "message" as const,
        id: t.id,
        at: t.created_at,
        who: t.author_name,
        company: t.author_company,
        text: t.title,
        thread_id: t.id,
        thread_title: t.title,
        is_private: t.is_private,
        order_id: t.order_id,
        order_code: t.seo_orders?.code ?? "",
        order_name: t.seo_orders?.name ?? "",
      })),
      ...(comments as unknown as CommentRow[])
        .filter((c) => c.seo_threads)
        .map((c) => ({
          kind: "comment" as const,
          id: c.id,
          at: c.created_at,
          who: c.author_name,
          company: c.author_company,
          text: `Re: ${c.seo_threads!.title}`,
          thread_id: c.thread_id,
          thread_title: c.seo_threads!.title,
          is_private: c.seo_threads!.is_private,
          order_id: c.order_id,
          order_code: c.seo_orders?.code ?? "",
          order_name: c.seo_orders?.name ?? "",
        })),
      ...(files as unknown as FileRow[])
        .filter((f) => f.seo_threads)
        .map((f) => ({
          kind: "file" as const,
          id: f.id,
          at: f.created_at,
          who: "",
          company: "",
          text: f.name,
          thread_id: f.thread_id,
          thread_title: f.seo_threads!.title,
          is_private: f.seo_threads!.is_private,
          order_id: f.order_id,
          order_code: f.seo_orders?.code ?? "",
          order_name: f.seo_orders?.name ?? "",
        })),
    ];
    return items.toSorted((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  },

  /** Calls `onChange` when a message or comment on this order changes (both sites and the portal live). */
  watch: (orderId: string, onChange: () => void) => {
    const channel = supabase
      .channel(`seo-messages-${orderId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "seo_threads", filter: `order_id=eq.${orderId}` },
        onChange,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "seo_thread_comments", filter: `order_id=eq.${orderId}` },
        onChange,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "seo_thread_reactions", filter: `order_id=eq.${orderId}` },
        onChange,
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  },
};
