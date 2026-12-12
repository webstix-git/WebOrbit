import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { PersonAvatar } from "@/platform/auth/avatars";
import { useMe } from "@/platform/auth/session";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isBlank, mentionsIn } from "../../lib/html";
import { sanitize } from "../../lib/sanitize";
import type { Comment, ThreadFile } from "../../messages-api";
import { reportHtml, ReportPicker, saveReport, type NewReport } from "../report-dialog";
import { RichTextEditor, type MentionPerson } from "./editor";
import { FileList, FilePicker } from "./parts";

/** Comments shown before "Show remaining comments" (Basecamp shows the last 75). */
export const COMMENTS_SHOWN = 75;

/** "Wed, 23 Sep at 8:35pm" in the person's time zone. */
export function commentTime(iso: string, timezone: string) {
  const d = new Date(iso);
  const o = { timeZone: timezone || undefined } as const;
  const day = d.toLocaleDateString("en-GB", { ...o, weekday: "short", day: "numeric", month: "short" });
  const time = d
    .toLocaleTimeString("en-US", { ...o, hour: "numeric", minute: "2-digit" })
    .replace(" ", "")
    .toLowerCase();
  return `${day.replace(",", ",")} at ${time}`;
}

interface Props {
  /** The project: where a report added from the comment box is saved. */
  orderId: string;
  comments: Comment[];
  files: ThreadFile[];
  me: string;
  timezone: string;
  canDeleteAny: boolean;
  /** Last time I had this message open before now: later comments by others are marked New. */
  lastRead: string | null;
  people: MentionPerson[];
  /** Who sees a comment: "Badger Smiles and everyone on the project", or "Webstix only". */
  audience: string;
  isPrivate: boolean;
  busy: boolean;
  onPost: (body: string, files: File[]) => Promise<boolean>;
  onEdit: (c: Comment, body: string) => Promise<boolean>;
  onDelete: (c: Comment) => void;
  onDeleteFile: (f: ThreadFile) => void;
}

/**
 * The comments under a message, the way Basecamp shows them: one list, oldest first, no nesting. Only the last
 * COMMENTS_SHOWN are loaded into view; "Show remaining comments" reveals the rest. The box at the bottom adds a
 * comment (with @mentions, a report or files).
 */
export function Conversation(p: Props) {
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [limit, setLimit] = useState(COMMENTS_SHOWN);
  const hidden = Math.max(0, p.comments.length - limit);
  const shown = hidden ? p.comments.slice(hidden) : p.comments;
  const isNew = (c: Comment) => !!p.lastRead && c.author_id !== p.me && c.created_at > p.lastRead;

  return (
    <div>
      {hidden > 0 && (
        <p className="border-y border-ink-100 bg-ink-50/70 px-5 py-2.5 text-sm text-ink-700 sm:px-6">
          These are the last <strong>{limit} comments</strong> out of {p.comments.length} total —{" "}
          <button
            type="button"
            className="font-semibold text-brand-700 hover:underline"
            onClick={() => setLimit(limit + COMMENTS_SHOWN)}
          >
            Show {Math.min(hidden, COMMENTS_SHOWN)} more
          </button>
        </p>
      )}
      <ol>
        {shown.map((c) => {
          const mine = c.author_id === p.me;
          const files = p.files.filter((f) => f.comment_id === c.id);
          return (
            <li
              key={c.id}
              id={`comment-${c.id}`}
              className={cn(
                "ui-comment group/c border-t border-ink-100 px-5 py-5 sm:px-6",
                isNew(c) && "ui-comment-new",
              )}
            >
              <article className="flex gap-4" aria-label={c.author_name}>
                <PersonAvatar id={c.author_id} name={c.author_name || "?"} size="md" className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="font-bold text-ink-900">{mine ? "You" : c.author_name || "Someone"}</span>
                    <time className="text-sm text-ink-500" dateTime={c.created_at}>
                      {commentTime(c.created_at, p.timezone)}
                      {c.edited_at ? " · edited" : ""}
                    </time>
                    {isNew(c) && (
                      <span className="rounded-full bg-brand-600 px-1.5 py-px text-[10px] font-bold text-white uppercase">
                        New
                      </span>
                    )}
                    {(mine || p.canDeleteAny) && editing?.id !== c.id && (
                      <span className="ml-auto flex items-center gap-1">
                        {mine && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label="Edit comment"
                            onClick={() => setEditing({ id: c.id, body: c.body })}
                          >
                            <Pencil />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          aria-label="Delete comment"
                          onClick={() => p.onDelete(c)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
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
                    <div
                      className="ui-prose mt-2 text-ink-800"
                      dangerouslySetInnerHTML={{ __html: sanitize(c.body) }}
                    />
                  )}
                  {files.length > 0 && (
                    <div className="mt-3">
                      <FileList files={files} me={p.me} canDeleteAny={p.canDeleteAny} onDeleted={p.onDeleteFile} />
                    </div>
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
      <div id="reply-box" className="scroll-mt-24 border-t border-ink-100 bg-ink-50/50 p-5 sm:p-6">
        <Composer
          orderId={p.orderId}
          people={p.people}
          audience={p.audience}
          isPrivate={p.isPrivate}
          busy={p.busy}
          onPost={p.onPost}
        />
      </div>
    </div>
  );
}

/** "Add a comment": rich text with @mentions, a report, files, and who will see it. Ctrl/Cmd + Enter sends. */
function Composer({
  orderId,
  people,
  audience,
  isPrivate,
  busy,
  onPost,
}: {
  orderId: string;
  people: MentionPerson[];
  audience: string;
  isPrivate: boolean;
  busy: boolean;
  onPost: (body: string, files: File[]) => Promise<boolean>;
}) {
  const me = useMe();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reports, setReports] = useState<NewReport[]>([]);
  const [key, setKey] = useState(0);
  const mentioned = people.filter((x) => mentionsIn(body).includes(x.id));
  async function send() {
    if (busy) return;
    let text = body;
    if (reports.length) {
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
    <div className="space-y-3">
      <p className="font-bold text-ink-900">Add a comment</p>
      <RichTextEditor
        key={key}
        label="Add a comment"
        value=""
        onChange={setBody}
        people={people}
        onSubmit={() => void send()}
        placeholder={
          isPrivate
            ? "Write a comment (Webstix only). Type @ to mention someone"
            : "Write a comment. Type @ to mention someone"
        }
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-start gap-2">
          {me.kind === "staff" && !isPrivate && (
            <ReportPicker orderId={orderId} reports={reports} onChange={setReports} />
          )}
          <FilePicker id="comment-files" files={files} onChange={setFiles} />
        </div>
        <Button disabled={busy} onClick={() => void send()}>
          Post this comment
        </Button>
      </div>
      <p className={cn("text-xs", isPrivate ? "font-medium text-red-700" : "text-ink-500")}>
        {isPrivate ? "Private: " : "Seen by "}
        {audience}.{mentioned.length > 0 && ` ${mentioned.map((m) => m.name).join(", ")} will be told.`}
        <span className="hidden sm:inline"> Ctrl + Enter to send.</span>
      </p>
    </div>
  );
}
