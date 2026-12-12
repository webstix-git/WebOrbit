import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { PersonAvatar } from "@/platform/auth/avatars";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { RichTextEditor } from "../components/messages/editor";
import { byCompany, FileList, PersonRow, PrivateBadge } from "../components/messages/parts";
import { commentTime, Conversation } from "../components/messages/conversation";
import { useMessagePaths } from "../components/messages/thread-list";
import { isBlank, mentionsIn } from "../lib/html";
import { sanitize } from "../lib/sanitize";
import { messagesApi, type Comment, type ThreadFile } from "../messages-api";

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
    const [order, comments, files, subscribers, members, reads] = await Promise.all([
      api.order(t.order_id),
      messagesApi.comments(thread),
      messagesApi.files(thread),
      messagesApi.subscribers(thread),
      api.members(t.order_id),
      messagesApi.reads([thread]),
    ]);
    return { t, order, comments, files, subscribers, members, lastRead: reads.get(thread) ?? null };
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
  const { t, order, comments, files, subscribers, members } = q.data;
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

  async function postComment(body: string, attach: File[]) {
    if (isBlank(body) && !attach.length) {
      toast.error("Write a comment or attach a file.");
      return false;
    }
    const mentions = mentionsIn(body);
    return run(
      async () => {
        const commentId = await messagesApi.postComment(
          t.id,
          isBlank(body) ? "<p>(file attached)</p>" : body,
          null,
          mentions,
        );
        if (attach.length) await messagesApi.attach(t, commentId, attach);
      },
      mentions.length
        ? `Comment posted. ${people
            .filter((x) => mentions.includes(x.id))
            .map((x) => x.name)
            .join(", ")} will be told.`
        : "Comment posted.",
    );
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

  // Basecamp's "Who's talking about this message?": the author and everyone who commented, once each.
  const talking = [
    { id: t.author_id, name: t.author_name, company: t.author_company },
    ...comments.map((c) => ({ id: c.author_id, name: c.author_name, company: c.author_company })),
  ].filter((x, i, a) => x.id && a.findIndex((y) => y.id === x.id) === i);

  return (
    <div>
      <Link
        to={paths.project}
        className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
      >
        ‹ All messages
      </Link>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <Card className={cn("min-w-0 overflow-hidden", t.is_private && "ui-private")}>
          <div className="flex items-start justify-between gap-4 px-5 pt-6 pb-5 sm:px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink-900">{t.title}</h1>
                {t.is_private && <PrivateBadge />}
              </div>
              <p className="mt-2 text-sm text-ink-600">
                <span className="text-ink-500">From </span>
                <strong className="font-semibold text-ink-900">{isAuthor ? "You" : t.author_name || "Someone"}</strong>
                {t.author_company && <span className="text-ink-500"> · {t.author_company}</span>}
              </p>
              <p className="text-sm text-ink-600">
                <span className="text-ink-500">Date </span>
                {commentTime(t.created_at, me.timezone)}
                {t.edited_at ? " · edited" : ""}
              </p>
              {(isAuthor || canDeleteAny) && !editing && (
                <p className="mt-3 flex gap-4 text-sm font-semibold">
                  {isAuthor && (
                    <button
                      type="button"
                      className="text-brand-700 hover:underline"
                      onClick={() => setEditing({ title: t.title, body: t.body })}
                    >
                      Edit this message
                    </button>
                  )}
                  <button type="button" className="text-red-700 hover:underline" onClick={() => void removeThread()}>
                    Delete
                  </button>
                </p>
              )}
            </div>
            <PersonAvatar id={t.author_id} name={t.author_name || "?"} size="lg" className="shrink-0" />
          </div>
          <div className="px-5 pb-6 sm:px-6">
            {editing ? (
              <div className="space-y-3">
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
              <div className="ui-prose" dangerouslySetInnerHTML={{ __html: sanitize(t.body) }} />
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
          </div>
          <Conversation
            orderId={t.order_id}
            comments={comments}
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
          />
        </Card>

        <div className="space-y-5 xl:sticky xl:top-20">
          <Card className="overflow-hidden">
            <h2 className="border-b border-ink-100 bg-ink-50/70 px-5 py-3 font-display text-sm font-bold text-ink-900">
              Comment notification
            </h2>
            <div className="space-y-4 p-5">
              <p className="text-sm text-ink-600">
                These people are subscribed to receive notifications when new comments are posted.
              </p>
              {subscribed && (
                <p className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-ink-900">You</span>
                  <button
                    type="button"
                    className="font-semibold text-brand-700 hover:underline disabled:opacity-50"
                    disabled={busy}
                    onClick={() =>
                      void run(() => messagesApi.unsubscribeMe(t.id, me.id), "You will no longer be notified.")
                    }
                  >
                    Unsubscribe
                  </button>
                </p>
              )}
              {byCompany(
                subscribers.filter((s) => s.profile_id !== me.id),
                ["Webstix", "Midwest Family Support"],
              ).map(([company, rows]) => (
                <div key={company}>
                  <p className="mb-1 text-sm font-bold text-ink-900">{company}</p>
                  <ul className="space-y-1.5 text-sm text-ink-800">
                    {rows.map((s) => (
                      <li key={s.profile_id}>
                        <PersonRow id={s.profile_id} name={s.display_name} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {!subscribed && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(() => messagesApi.subscribeMe(t.id, me.id), "You will be notified of new comments.")
                  }
                >
                  Subscribe me
                </Button>
              )}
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
          <Card className="overflow-hidden">
            <h2 className="border-b border-ink-100 bg-ink-50/70 px-5 py-3 font-display text-sm font-bold text-ink-900">
              Who’s talking about this message?
            </h2>
            <ul className="space-y-3 p-5">
              {talking.map((x) => (
                <li key={x.id} className="flex items-center gap-3">
                  <PersonAvatar id={x.id} name={x.name || "?"} size="sm" />
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-sm font-semibold text-ink-900">{x.name}</p>
                    <p className="truncate text-xs text-ink-500">{x.company}</p>
                  </div>
                </li>
              ))}
            </ul>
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
