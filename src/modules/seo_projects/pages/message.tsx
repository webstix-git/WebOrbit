import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BellOff, BellRing, Check, MessagesSquare, Pencil, Reply, Trash2, Undo2, UserPlus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { when } from "../data";
import { RichTextEditor } from "../components/messages/editor";
import { byCompany, Byline, FileList, PersonRow, PrivateBadge } from "../components/messages/parts";
import { Conversation, ReactionBar } from "../components/messages/conversation";
import { useMessagePaths } from "../components/messages/thread-list";
import { isBlank, mentionsIn } from "../lib/html";
import { sanitize } from "../lib/sanitize";
import { messagesApi, type Comment, type ReactionKey, type ThreadFile } from "../messages-api";

/** One message with its comments, files and subscribers. Same page for staff (both sites) and clients (portal). */
export default function MessagePage() {
  const { id = "", thread = "" } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const paths = useMessagePaths(id);
  const q = useQuery(async () => {
    const t = await messagesApi.thread(thread);
    if (!t) return { t: null } as const;
    const [order, comments, files, subscribers, members, reactions, reads] = await Promise.all([
      api.order(t.order_id),
      messagesApi.comments(thread),
      messagesApi.files(thread),
      messagesApi.subscribers(thread),
      api.members(t.order_id),
      messagesApi.reactions(thread),
      messagesApi.reads([thread]),
    ]);
    return { t, order, comments, files, subscribers, members, reactions, lastRead: reads.get(thread) ?? null };
  }, [thread]);
  const reload = q.reload;
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ title: string; body: string } | null>(null);
  const [adding, setAdding] = useState("");
  const marked = useRef("");
  // When I last had it open before this visit: comments after that are New (kept while I stay on the page).
  const [lastRead, setLastRead] = useState<string | null | undefined>(undefined);
  if (q.data?.t && lastRead === undefined) setLastRead(q.data.lastRead);

  // Live: new comments from either company or the client appear without reloading.
  useEffect(() => messagesApi.watch(id, () => void reload()), [id, reload]);
  // Opening the message (and every refresh while open) marks it read.
  const last = q.data?.t?.last_activity_at;
  useEffect(() => {
    if (last && marked.current !== last) {
      marked.current = last;
      void messagesApi.markRead(thread).catch(() => undefined);
    }
  }, [last, thread]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  if (!q.data.t) return <ErrorNote error="This message does not exist, was deleted, or is not shared with you." />;
  const { t, order, comments, files, subscribers, members, reactions } = q.data;
  const isAuthor = t.author_id === me.id;
  const canDeleteAny = me.is_super_admin;
  const subscribed = subscribers.some((s) => s.profile_id === me.id);
  const filesOf = (commentId: string | null) => files.filter((f) => f.comment_id === commentId);
  const canSee = (m: { kind: string; company: string }) =>
    !t.is_private || (m.kind === "staff" && m.company === "Webstix");
  // @mentions: people on the project who may see this message.
  const people = members
    .filter((m) => m.profile_id !== me.id && canSee(m))
    .map((m) => ({ id: m.profile_id, name: m.display_name, hint: m.company }));
  const clientCompany = members.find((m) => m.kind === "client")?.company ?? order.name;
  const audience = t.is_private
    ? "only Webstix staff see this"
    : `everyone on the project${clientCompany ? `, including ${clientCompany}` : ""}`;
  const notSubscribed = members.filter(
    (m) =>
      !subscribers.some((s) => s.profile_id === m.profile_id) &&
      (!t.is_private || (m.kind === "staff" && m.company === "Webstix")),
  );

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      if (done) toast.success(done);
      await reload();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function postComment(body: string, parent: string | null, attach: File[]) {
    if (isBlank(body) && !attach.length) {
      toast.error(parent ? "Write a reply first." : "Write a comment or attach a file.");
      return false;
    }
    const mentions = mentionsIn(body);
    return run(
      async () => {
        const commentId = await messagesApi.postComment(
          t.id,
          isBlank(body) ? "<p>(file attached)</p>" : body,
          parent,
          mentions,
        );
        if (attach.length) await messagesApi.attach(t, commentId, attach);
      },
      mentions.length
        ? `${parent ? "Reply" : "Comment"} posted. ${people
            .filter((x) => mentions.includes(x.id))
            .map((x) => x.name)
            .join(", ")} will be told.`
        : `${parent ? "Reply" : "Comment"} posted.`,
    );
  }

  async function react(commentId: string | null, emoji: ReactionKey) {
    try {
      await messagesApi.toggleReaction(t.id, commentId, emoji);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  async function removeThread() {
    if (
      !(await confirm({
        title: `Delete "${t.title}"?`,
        message: "Its comments and files go with it.",
        confirmLabel: "Delete",
        tone: "danger",
      }))
    )
      return;
    try {
      await messagesApi.deleteThread(t.id);
      toast.success("Message deleted.");
      navigate(paths.project, { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  async function removeComment(c: Comment) {
    if (await confirm({ title: "Delete this comment?", confirmLabel: "Delete", tone: "danger" }))
      void run(() => messagesApi.deleteComment(c.id), "Comment deleted.");
  }

  async function removeFile(f: ThreadFile) {
    if (await confirm({ title: `Delete ${f.name}?`, confirmLabel: "Delete", tone: "danger" }))
      void run(() => messagesApi.deleteFile(f), "File deleted.");
  }

  async function saveEdit() {
    if (!editing?.title.trim()) return toast.error("Give the message a title.");
    if (await run(() => messagesApi.editThread(t.id, editing.title.trim(), editing.body), "Message saved."))
      setEditing(null);
  }

  return (
    <div>
      <RecordHeader
        backTo={paths.project}
        backLabel={order.name || order.code}
        title={t.title}
        subtitle={`${order.name || "Project"} · ${order.code}`}
        badges={
          <>
            {t.is_private && <PrivateBadge />}
            {t.resolved_at && <Badge tone="green">Done</Badge>}
          </>
        }
        mode="view"
        extra={
          <div className="flex flex-wrap gap-2">
            {me.kind === "staff" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => messagesApi.setDone(t.id, !t.resolved_at),
                    t.resolved_at ? "Reopened." : "Marked done. It comes back if someone replies.",
                  )
                }
              >
                {t.resolved_at ? <Undo2 /> : <Check />}
                {t.resolved_at ? "Reopen" : "Mark done"}
              </Button>
            )}
            {isAuthor && !editing && (
              <Button variant="outline" onClick={() => setEditing({ title: t.title, body: t.body })}>
                <Pencil />
                Edit
              </Button>
            )}
            {(isAuthor || canDeleteAny) && (
              <Button variant="outline" onClick={() => void removeThread()} aria-label="Delete message">
                <Trash2 />
                Delete
              </Button>
            )}
          </div>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <Card className={cn("p-5 sm:p-6", t.is_private && "ui-private")}>
            <Byline
              id={t.author_id}
              name={t.author_name}
              company={t.author_company}
              at={when(t.created_at, me.timezone, true)}
              extra={t.edited_at ? " · edited" : undefined}
            />
            {editing ? (
              <div className="mt-4 space-y-3">
                <Input
                  aria-label="Title"
                  value={editing.title}
                  maxLength={200}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
                <RichTextEditor
                  label="Message"
                  value={editing.body}
                  onChange={(body) => setEditing({ ...editing, body })}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button disabled={busy} onClick={() => void saveEdit()}>
                    Save message
                  </Button>
                </div>
              </div>
            ) : (
              <div className="ui-prose mt-4" dangerouslySetInnerHTML={{ __html: sanitize(t.body) }} />
            )}
            {filesOf(null).length > 0 && (
              <div className="mt-4">
                <FileList
                  files={filesOf(null)}
                  me={me.id}
                  canDeleteAny={canDeleteAny}
                  onDeleted={(f) => void removeFile(f)}
                />
              </div>
            )}
            {!editing && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const box = document.getElementById("reply-box");
                    box?.scrollIntoView({ behavior: "smooth", block: "center" });
                    box?.querySelector<HTMLElement>(".tiptap")?.focus({ preventScroll: true });
                  }}
                >
                  <Reply />
                  Reply
                </Button>
                <ReactionBar
                  reactions={reactions.filter((r) => !r.comment_id)}
                  me={me.id}
                  label="the message"
                  onToggle={(e) => void react(null, e)}
                />
              </div>
            )}
          </Card>

          <Card>
            <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 px-5 py-4">
              <span className="ui-section-icon grid size-9 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600">
                <MessagesSquare className="size-4" />
              </span>
              <h2 className="font-display text-lg font-bold text-ink-900">
                Conversation{comments.length ? ` · ${comments.length}` : ""}
              </h2>
              {(() => {
                const fresh = comments.filter((c) => lastRead && c.author_id !== me.id && c.created_at > lastRead);
                return fresh.length ? (
                  <button
                    type="button"
                    className="ml-auto rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-100"
                    onClick={() =>
                      document
                        .getElementById(`comment-${fresh[0].id}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "center" })
                    }
                  >
                    {fresh.length} new since your last visit
                  </button>
                ) : null;
              })()}
            </div>
            <Conversation
              comments={comments}
              reactions={reactions}
              files={files}
              me={me.id}
              timezone={me.timezone}
              canDeleteAny={canDeleteAny}
              lastRead={lastRead ?? null}
              people={people}
              audience={audience}
              isPrivate={t.is_private}
              busy={busy}
              onPost={postComment}
              onEdit={(c, body) => run(() => messagesApi.editComment(c.id, body), "Comment saved.")}
              onDelete={(c) => void removeComment(c)}
              onDeleteFile={(f) => void removeFile(f)}
              onReact={(c, e) => void react(c, e)}
            />
            <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
              {subscribers.length - (subscribed ? 1 : 0)} other subscriber
              {subscribers.length - (subscribed ? 1 : 0) === 1 ? "" : "s"} will be notified. Commenting subscribes you;
              @mention someone to bring them in.
            </p>
          </Card>
        </div>

        <div className="space-y-5 xl:sticky xl:top-20">
          <Card>
            <CardHeader
              title="Subscribed"
              description="They get every comment on this message."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () =>
                        subscribed ? messagesApi.unsubscribeMe(t.id, me.id) : messagesApi.subscribeMe(t.id, me.id),
                      subscribed ? "You will no longer be notified." : "You will be notified of new comments.",
                    )
                  }
                >
                  {subscribed ? <BellOff /> : <BellRing />}
                  {subscribed ? "Unsubscribe" : "Subscribe"}
                </Button>
              }
            />
            <div className="space-y-4 p-5">
              {byCompany(subscribers, ["Webstix", "Midwest Family Support"]).map(([company, rows]) => (
                <div key={company}>
                  <p className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">{company}</p>
                  <ul className="space-y-1.5 text-sm text-ink-800">
                    {rows.map((s) => (
                      <li key={s.profile_id}>
                        <PersonRow id={s.profile_id} name={s.display_name} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {!subscribers.length && <p className="text-sm text-ink-500">Nobody yet.</p>}
              {notSubscribed.length > 0 && (
                <div className="flex gap-2 border-t border-ink-100 pt-4">
                  <Combobox
                    aria-label="Notify someone else"
                    className="min-w-0 flex-1"
                    value={adding}
                    onChange={setAdding}
                    placeholder="Notify someone else"
                    options={notSubscribed.map((m) => ({
                      value: m.profile_id,
                      label: m.display_name,
                      hint: m.company,
                    }))}
                  />
                  <Button
                    size="icon"
                    aria-label="Add to subscribers"
                    disabled={!adding || busy}
                    onClick={() =>
                      void run(() => messagesApi.subscribe(t.id, [adding]), "Subscribed.").then(
                        (ok) => ok && setAdding(""),
                      )
                    }
                  >
                    <UserPlus />
                  </Button>
                </div>
              )}
            </div>
          </Card>
          {t.is_private && (
            <p className="px-1 text-xs text-ink-500">
              Private: only Webstix staff can see this message, its comments and files, or be notified about it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
