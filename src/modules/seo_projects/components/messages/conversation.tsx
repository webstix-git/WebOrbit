import { useState } from "react";
import { CornerDownRight, MessageSquareReply, Pencil, Send, SmilePlus, Trash2 } from "lucide-react";
import { PersonAvatar } from "@/platform/auth/avatars";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RowMenu } from "../row-menu";
import { isBlank, mentionHtml, mentionsIn, relTime } from "../../lib/html";
import { sanitize } from "../../lib/sanitize";
import { REACTIONS, type Comment, type Reaction, type ReactionKey, type ThreadFile } from "../../messages-api";
import { useMe } from "@/platform/auth/session";
import { reportHtml, ReportPicker, saveReport, type NewReport } from "../report-dialog";
import { RichTextEditor, type MentionPerson } from "./editor";
import { FileList, FilePicker } from "./parts";

/** Replies shown under a comment before "Show n earlier replies". */
const REPLIES_SHOWN = 3;

/**
 * Reaction chips under a message or comment: one chip per reaction with its count (mine highlighted), and a
 * button to add one. A reaction says "seen" or "agreed" without another "noted" comment.
 */
export function ReactionBar({
  reactions,
  me,
  onToggle,
  label,
}: {
  reactions: Reaction[];
  me: string;
  onToggle: (emoji: ReactionKey) => void;
  /** "the message" or "Dana's comment", for screen readers */
  label: string;
}) {
  const [picking, setPicking] = useState(false);
  const counts = REACTIONS.map((r) => ({ ...r, who: reactions.filter((x) => x.emoji === r.key) })).filter(
    (r) => r.who.length,
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {counts.map((r) => {
        const mine = r.who.some((x) => x.profile_id === me);
        const names = r.who.map((x) => (x.profile_id === me ? "You" : x.display_name)).join(", ");
        return (
          <button
            key={r.key}
            type="button"
            aria-pressed={mine}
            title={`${names}: ${r.label}`}
            aria-label={`${r.label}, ${r.who.length}: ${names}. ${mine ? "Take back" : "Add"} on ${label}`}
            onClick={() => onToggle(r.key)}
            className={cn(
              "ui-reaction inline-flex h-7 items-center gap-1 rounded-full border px-2 text-sm tabular-nums transition",
              mine
                ? "border-brand-300 bg-brand-50 font-semibold text-brand-800"
                : "border-ink-200 bg-white text-ink-700 hover:border-ink-300",
            )}
          >
            <span aria-hidden="true">{r.emoji}</span>
            {r.who.length}
          </button>
        );
      })}
      {picking ? (
        <span
          className="inline-flex items-center gap-0.5 rounded-full border border-ink-200 bg-white px-1 shadow-sm"
          role="group"
          aria-label={`React to ${label}`}
        >
          {REACTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              title={r.label}
              aria-label={r.label}
              onClick={() => {
                setPicking(false);
                onToggle(r.key);
              }}
              className="grid size-7 place-items-center rounded-full text-base transition hover:scale-110 hover:bg-ink-100"
            >
              {r.emoji}
            </button>
          ))}
        </span>
      ) : (
        <button
          type="button"
          aria-label={`Add a reaction to ${label}`}
          title="Add a reaction"
          onClick={() => setPicking(true)}
          className="grid size-7 place-items-center rounded-full text-ink-500 hover:bg-ink-100 hover:text-ink-800"
        >
          <SmilePlus className="size-4" />
        </button>
      )}
    </div>
  );
}

interface Props {
  /** The project: where a report added from the comment box is saved. */
  orderId: string;
  comments: Comment[];
  reactions: Reaction[];
  files: ThreadFile[];
  me: string;
  timezone: string;
  canDeleteAny: boolean;
  /** Last time I had this message open before now: later comments by others are marked New. */
  lastRead: string | null;
  people: MentionPerson[];
  /** Who sees a reply: "Badger Smiles and everyone on the project", or "Webstix only". */
  audience: string;
  isPrivate: boolean;
  busy: boolean;
  onPost: (body: string, parent: string | null, files: File[]) => Promise<boolean>;
  onEdit: (c: Comment, body: string) => Promise<boolean>;
  onDelete: (c: Comment) => void;
  onDeleteFile: (f: ThreadFile) => void;
  onReact: (commentId: string | null, emoji: ReactionKey) => void;
}

/**
 * The conversation under a message: comments oldest first, each with its replies (one level, like Basecamp; a
 * reply to a reply joins the same conversation and @mentions the person). New comments since my last visit are
 * marked. The box at the bottom starts a new comment.
 */
export function Conversation(p: Props) {
  const [replyTo, setReplyTo] = useState<{ top: string; seed: string; key: number } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [now] = useState(() => Date.now());

  const ids = new Set(p.comments.map((c) => c.id));
  // A reply whose comment was deleted still shows, under a "deleted" placeholder.
  const tops = p.comments.filter((c) => !c.parent_id);
  const orphanTops = [
    ...new Set(p.comments.filter((c) => c.parent_id && !ids.has(c.parent_id)).map((c) => c.parent_id!)),
  ];
  const groups = [
    ...tops.map((c) => ({ id: c.id, top: c as Comment | null, at: c.created_at })),
    ...orphanTops.map((id) => ({
      id,
      top: null,
      at: p.comments.find((c) => c.parent_id === id)!.created_at,
    })),
  ].toSorted((a, b) => a.at.localeCompare(b.at));
  const repliesOf = (id: string) => p.comments.filter((c) => c.parent_id === id);
  const isNew = (c: Comment) => !!p.lastRead && c.author_id !== p.me && c.created_at > p.lastRead;

  function startReply(top: string, to: Comment) {
    setReplyTo({
      top,
      seed:
        to.author_id !== p.me && p.people.some((x) => x.id === to.author_id)
          ? mentionHtml(to.author_id, to.author_name)
          : "",
      key: Date.now(),
    });
  }

  function item(c: Comment, top: string, reply: boolean) {
    const mine = c.author_id === p.me;
    const files = p.files.filter((f) => f.comment_id === c.id);
    return (
      <article
        id={`comment-${c.id}`}
        className={cn("ui-comment group/c relative flex gap-3", isNew(c) && "ui-comment-new")}
        aria-label={`${c.author_name}${reply ? ", reply" : ""}`}
      >
        <PersonAvatar id={c.author_id} name={c.author_name || "?"} size={reply ? "sm" : "md"} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pr-9">
            <span className="font-semibold text-ink-900">{mine ? "You" : c.author_name || "Someone"}</span>
            {c.author_company && <span className="text-xs text-ink-500">{c.author_company}</span>}
            <time
              className="text-xs text-ink-500"
              dateTime={c.created_at}
              title={new Date(c.created_at).toLocaleString("en-US", { timeZone: p.timezone || undefined })}
            >
              {relTime(c.created_at, now, p.timezone)}
              {c.edited_at ? " · edited" : ""}
            </time>
            {isNew(c) && (
              <span className="rounded-full bg-brand-600 px-1.5 py-px text-[10px] font-bold text-white uppercase">
                New
              </span>
            )}
            {(mine || p.canDeleteAny) && editing?.id !== c.id && (
              <RowMenu
                label={`More for ${mine ? "your" : `${c.author_name}'s`} comment`}
                className="absolute top-0 right-0 opacity-100 sm:opacity-0 sm:group-hover/c:opacity-100 sm:focus-within:opacity-100"
                actions={[
                  ...(mine ? [{ label: "Edit", icon: Pencil, run: () => setEditing({ id: c.id, body: c.body }) }] : []),
                  { label: "Delete", icon: Trash2, danger: true, run: () => p.onDelete(c) },
                ]}
              />
            )}
          </div>
          {editing?.id === c.id ? (
            <div className="mt-2 space-y-2">
              <RichTextEditor
                label="Edit comment"
                value={editing.body}
                people={p.people}
                autoFocus
                onChange={(body) => setEditing({ id: c.id, body })}
                onSubmit={() => void p.onEdit(c, editing.body).then((ok) => ok && setEditing(null))}
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={p.busy || isBlank(editing.body)}
                  onClick={() => void p.onEdit(c, editing.body).then((ok) => ok && setEditing(null))}
                >
                  Save comment
                </Button>
              </div>
            </div>
          ) : (
            <div className="ui-prose mt-1 text-ink-800" dangerouslySetInnerHTML={{ __html: sanitize(c.body) }} />
          )}
          {files.length > 0 && (
            <div className="mt-2">
              <FileList files={files} me={p.me} canDeleteAny={p.canDeleteAny} onDeleted={p.onDeleteFile} />
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <ReactionBar
              reactions={p.reactions.filter((r) => r.comment_id === c.id)}
              me={p.me}
              label={mine ? "your comment" : `${c.author_name}'s comment`}
              onToggle={(e) => p.onReact(c.id, e)}
            />
            <button
              type="button"
              onClick={() => startReply(top, c)}
              className="inline-flex items-center gap-1 text-sm font-semibold text-ink-600 hover:text-brand-700"
            >
              <MessageSquareReply className="size-4" />
              Reply
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div>
      {!groups.length && (
        <p className="px-5 py-8 text-center text-sm text-ink-500">No replies yet. Write the first one below.</p>
      )}
      <ol className="divide-y divide-ink-100">
        {groups.map((g) => {
          const replies = repliesOf(g.id);
          const firstNew = replies.findIndex(isNew);
          const collapse =
            !open.has(g.id) &&
            replies.length > REPLIES_SHOWN &&
            (firstNew === -1 || firstNew >= replies.length - REPLIES_SHOWN);
          const shown = collapse ? replies.slice(-REPLIES_SHOWN) : replies;
          return (
            <li key={g.id} className="px-5 py-4">
              {g.top ? (
                item(g.top, g.id, false)
              ) : (
                <p className="flex items-center gap-2 text-sm text-ink-500 italic">This comment was deleted.</p>
              )}
              {(replies.length > 0 || replyTo?.top === g.id) && (
                <div className="ui-replies mt-3 ml-4 space-y-4 border-l-2 border-ink-100 pl-4 sm:ml-5 sm:pl-5">
                  {collapse && (
                    <button
                      type="button"
                      onClick={() => setOpen(new Set([...open, g.id]))}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
                    >
                      <CornerDownRight className="size-4" />
                      Show {replies.length - REPLIES_SHOWN} earlier{" "}
                      {replies.length - REPLIES_SHOWN === 1 ? "reply" : "replies"}
                    </button>
                  )}
                  {shown.map((r) => (
                    <div key={r.id}>{item(r, g.id, true)}</div>
                  ))}
                  {replyTo?.top === g.id && (
                    <Composer
                      key={replyTo.key}
                      reply
                      seed={replyTo.seed}
                      people={p.people}
                      audience={p.audience}
                      isPrivate={p.isPrivate}
                      busy={p.busy}
                      onCancel={() => setReplyTo(null)}
                      onPost={(body, files) =>
                        p.onPost(body, g.id, files).then((ok) => {
                          if (ok) setReplyTo(null);
                          return ok;
                        })
                      }
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div id="reply-box" className="scroll-mt-24 border-t border-ink-100 p-4 sm:p-5">
        <Composer
          orderId={p.orderId}
          people={p.people}
          audience={p.audience}
          isPrivate={p.isPrivate}
          busy={p.busy}
          onPost={(body, files) => p.onPost(body, null, files)}
        />
      </div>
    </div>
  );
}

/** The comment box: rich text with @mentions, files, and who will see it. Ctrl/Cmd + Enter sends. */
function Composer({
  reply,
  orderId,
  seed = "",
  people,
  audience,
  isPrivate,
  busy,
  onPost,
  onCancel,
}: {
  reply?: boolean;
  orderId?: string;
  seed?: string;
  people: MentionPerson[];
  audience: string;
  isPrivate: boolean;
  busy: boolean;
  onPost: (body: string, files: File[]) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(seed);
  const [files, setFiles] = useState<File[]>([]);
  const [reports, setReports] = useState<NewReport[]>([]);
  const me = useMe();
  const [key, setKey] = useState(0);
  const mentioned = people.filter((x) => mentionsIn(body).includes(x.id));
  async function send() {
    if (busy) return;
    let text = body;
    if (reports.length && orderId) {
      try {
        await Promise.all(reports.map((r) => saveReport(orderId, r)));
      } catch {
        return;
      }
      text = (isBlank(body) ? "" : body) + reports.map(reportHtml).join("");
      setReports([]);
    }
    if (await onPost(text, files)) {
      setBody("");
      setFiles([]);
      setKey((k) => k + 1);
    }
  }
  return (
    <div className={cn("space-y-2.5", reply && "ui-reply-box")}>
      <RichTextEditor
        key={key}
        label={reply ? "Write a reply" : "Add a comment"}
        value={key ? "" : seed}
        onChange={setBody}
        people={people}
        compact={reply}
        autoFocus={reply}
        onSubmit={() => void send()}
        placeholder={
          reply
            ? "Write a reply…"
            : isPrivate
              ? "Add a comment (Webstix only). Type @ to mention someone"
              : "Add a comment. Type @ to mention someone"
        }
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className={cn("min-w-0 text-xs sm:flex-1", isPrivate ? "font-medium text-red-700" : "text-ink-500")}>
          {isPrivate ? "Private: " : "Seen by "}
          {audience}.{mentioned.length > 0 && ` ${mentioned.map((m) => m.name).join(", ")} will be told.`}
          <span className="hidden sm:inline"> Ctrl + Enter to send.</span>
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!reply && orderId && me.kind === "staff" && !isPrivate && (
            <ReportPicker orderId={orderId} reports={reports} onChange={setReports} />
          )}
          {!reply && <FilePicker id="comment-files" files={files} onChange={setFiles} />}
          {onCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button size={reply ? "sm" : "md"} disabled={busy} onClick={() => void send()}>
            <Send />
            {reply ? "Send reply" : "Post comment"}
          </Button>
        </div>
      </div>
    </div>
  );
}
