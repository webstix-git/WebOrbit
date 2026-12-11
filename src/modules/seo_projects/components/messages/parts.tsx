import { PersonAvatar } from "@/platform/auth/avatars";
import { useRef } from "react";
import { Download, Lock, Paperclip, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { fileSize } from "../../lib/html";
import { messagesApi, type ThreadFile } from "../../messages-api";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** "Private · Webstix only" */
export function PrivateBadge() {
  return (
    <Badge tone="red">
      <Lock className="size-3" />
      Private · Webstix only
    </Badge>
  );
}

/** Name, company and time, with the person's picture (initials when they have none). */
export function Byline({
  id,
  name,
  company,
  at,
  extra,
}: {
  id?: string | null;
  name: string;
  company: string;
  at: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PersonAvatar id={id} name={name || "?"} size="md" />
      <div className="min-w-0 text-sm">
        <p className="truncate">
          <span className="font-semibold text-ink-900">{name || "Someone"}</span>
          {company && <span className="text-ink-500"> · {company}</span>}
        </p>
        <p className="text-xs text-ink-500">
          {at}
          {extra}
        </p>
      </div>
    </div>
  );
}

/** Choose files to attach (not uploaded until the message or comment is posted). */
export function FilePicker({ files, onChange, id }: { files: File[]; onChange: (files: File[]) => void; id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  return (
    <div className="space-y-2">
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          const big = picked.filter((f) => f.size > MAX_FILE_BYTES);
          if (big.length) toast.error(`${big.map((f) => f.name).join(", ")}: files can be up to 25 MB.`);
          onChange([...files, ...picked.filter((f) => f.size <= MAX_FILE_BYTES)]);
          e.target.value = "";
        }}
      />
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
        <Paperclip />
        Attach files
      </Button>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-ink-200 bg-white py-1 pr-1 pl-2.5 text-sm"
            >
              <span className="truncate">{f.name}</span>
              <span className="shrink-0 text-xs text-ink-500">{fileSize(f.size)}</span>
              <Button
                size="icon"
                variant="ghost"
                className="size-6"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Attached files: download (a short-lived link), delete your own. */
export function FileList({
  files,
  me,
  canDeleteAny,
  onDeleted,
}: {
  files: ThreadFile[];
  me: string;
  canDeleteAny: boolean;
  onDeleted: (f: ThreadFile) => void;
}) {
  const toast = useToast();
  if (!files.length) return null;
  async function open(f: ThreadFile) {
    try {
      window.location.assign(await messagesApi.fileUrl(f));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li
          key={f.id}
          className="inline-flex max-w-full items-center gap-1 rounded-lg border border-ink-200 bg-white py-1 pr-1 pl-2.5 text-sm"
        >
          <button
            type="button"
            className="inline-flex min-w-0 items-center gap-1.5 text-brand-700 hover:underline"
            onClick={() => void open(f)}
          >
            <Download className="size-3.5 shrink-0" />
            <span className="truncate">{f.name}</span>
          </button>
          <span className="shrink-0 text-xs text-ink-500">{fileSize(f.size_bytes)}</span>
          {(f.uploaded_by === me || canDeleteAny) && (
            <Button
              size="icon"
              variant="ghost"
              className="size-6"
              aria-label={`Delete ${f.name}`}
              onClick={() => onDeleted(f)}
            >
              <Trash2 />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A person in a people list: picture and name. */
export function PersonRow({ id, name, children }: { id: string; name: string; children?: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <PersonAvatar id={id} name={name || "?"} size="sm" />
      <span className="truncate">{name}</span>
      {children}
    </span>
  );
}

/** People grouped by company (Webstix, Midwest Family Support, the client), like the old project sidebar. */
export function byCompany<T extends { company: string }>(rows: T[], order: string[] = []): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const r of rows) groups.set(r.company || "Other", [...(groups.get(r.company || "Other") ?? []), r]);
  const rank = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length);
  return [...groups.entries()].toSorted((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}
