import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BellOff, BellRing, Pencil, Send, Trash2, UserPlus } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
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
import { byCompany, Byline, FileList, FilePicker, PersonRow, PrivateBadge } from "../components/messages/parts";
import { useMessagePaths } from "../components/messages/thread-list";
import { isBlank } from "../lib/html";
import { sanitize } from "../lib/sanitize";
import { messagesApi, type Comment, type ThreadFile } from "../messages-api";

const SHOW_AT_ONCE = 50;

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
    const [order, comments, files, subscribers, members] = await Promise.all([
      api.order(t.order_id),
      messagesApi.comments(thread),
      messagesApi.files(thread),
      messagesApi.subscribers(thread),
      api.members(t.order_id),
    ]);
    return { t, order, comments, files, subscribers, members };
  }, [thread]);
  const reload = q.reload;
  const [comment, setComment] = useState("");
  const [commentKey, setCommentKey] = useState(0);
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ title: string; body: string } | null>(null);
  const [editingComment, setEditingComment] = useState<{ id: string; body: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState("");
  const marked = useRef("");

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
  const { t, order, comments, files, subscribers, members } = q.data;
  const isAuthor = t.author_id === me.id;
  const canDeleteAny = me.is_super_admin;
  const subscribed = subscribers.some((s) => s.profile_id === me.id);
  const filesOf = (commentId: string | null) => files.filter((f) => f.comment_id === commentId);
  const shown = showAll || comments.length <= SHOW_AT_ONCE ? comments : comments.slice(-SHOW_AT_ONCE);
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

  async function postComment() {
    if (isBlank(comment) && !commentFiles.length) return toast.error("Write a comment or attach a file.");
    const ok = await run(async () => {
      const commentId = await messagesApi.postComment(t.id, isBlank(comment) ? "<p>(file attached)</p>" : comment);
      if (commentFiles.length) await messagesApi.attach(t, commentId, commentFiles);
    }, "Comment posted.");
    if (ok) {
      setComment("");
      setCommentFiles([]);
      setCommentKey((k) => k + 1);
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
        badges={t.is_private ? <PrivateBadge /> : undefined}
        mode="view"
        extra={
          <div className="flex flex-wrap gap-2">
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
          </Card>

          <Card>
            <CardHeader title={`Comments (${comments.length})`} />
            {comments.length > shown.length && (
              <button
                type="button"
                className="w-full border-b border-ink-100 px-5 py-2.5 text-left text-sm text-brand-700 hover:bg-ink-50"
                onClick={() => setShowAll(true)}
              >
                These are the last {shown.length} of {comments.length} comments. Show all
              </button>
            )}
            <ul className="divide-y divide-ink-100">
              {shown.map((c) => (
                <li key={c.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-2">
                    <Byline
                      id={c.author_id}
                      name={c.author_name}
                      company={c.author_company}
                      at={when(c.created_at, me.timezone, true)}
                      extra={c.edited_at ? " · edited" : undefined}
                    />
                    <div className="flex shrink-0 gap-1">
                      {c.author_id === me.id && editingComment?.id !== c.id && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit comment"
                          onClick={() => setEditingComment({ id: c.id, body: c.body })}
                        >
                          <Pencil />
                        </Button>
                      )}
                      {(c.author_id === me.id || canDeleteAny) && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete comment"
                          onClick={() => void removeComment(c)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </div>
                  {editingComment?.id === c.id ? (
                    <div className="mt-3 space-y-2 sm:pl-10">
                      <RichTextEditor
                        label="Comment"
                        value={editingComment.body}
                        onChange={(body) => setEditingComment({ id: c.id, body })}
                      />
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setEditingComment(null)}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy || isBlank(editingComment.body)}
                          onClick={() =>
                            void run(() => messagesApi.editComment(c.id, editingComment.body), "Comment saved.").then(
                              (ok) => ok && setEditingComment(null),
                            )
                          }
                        >
                          Save comment
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="ui-prose mt-2 sm:pl-10" dangerouslySetInnerHTML={{ __html: sanitize(c.body) }} />
                  )}
                  {filesOf(c.id).length > 0 && (
                    <div className="mt-3 sm:pl-10">
                      <FileList
                        files={filesOf(c.id)}
                        me={me.id}
                        canDeleteAny={canDeleteAny}
                        onDeleted={(f) => void removeFile(f)}
                      />
                    </div>
                  )}
                </li>
              ))}
              {!comments.length && <li className="px-5 py-4 text-sm text-ink-500">No comments yet.</li>}
            </ul>
            <div className="space-y-3 border-t border-ink-100 p-4 sm:p-5">
              <RichTextEditor
                key={commentKey}
                label="Add a comment"
                value=""
                onChange={setComment}
                placeholder={t.is_private ? "Add a comment (Webstix only)…" : "Add a comment…"}
              />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <FilePicker id="comment-files" files={commentFiles} onChange={setCommentFiles} />
                <Button disabled={busy} onClick={() => void postComment()}>
                  <Send />
                  Post comment
                </Button>
              </div>
              <p className="text-xs text-ink-500">
                {subscribers.length - (subscribed ? 1 : 0)} other subscriber
                {subscribers.length - (subscribed ? 1 : 0) === 1 ? "" : "s"} will be notified. Commenting subscribes
                you.
              </p>
            </div>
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
