/**
 * Message bodies are HTML from the rich-text editor. They are cleaned with DOMPurify before they are saved and
 * again before they are shown (sanitize.ts), so a hand-made request cannot store a script that runs for others.
 * These helpers work on text only (no DOM), so they also run in unit tests.
 */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Plain text of a message body: tags removed, block ends become spaces, entities decoded, spaces collapsed. */
export function plainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/h\d|\/blockquote)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();
}

/** The first words of a body for lists ("…" when cut). */
export function preview(html: string, max = 160): string {
  const t = plainText(html);
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trimEnd()}…`;
}

/** True when the editor holds nothing worth sending (e.g. "<p></p>"). */
export function isBlank(html: string): boolean {
  return !plainText(html) && !/<(img|li)\b/i.test(html);
}

/** "2.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A storage-safe file name: letters, digits, dot, dash, underscore; keeps the extension. */
export function safeFileName(name: string): string {
  const clean = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (clean || "file").slice(-120);
}

/** People @mentioned in a body (the editor writes <span data-type="mention" data-id="…">), each once. */
export function mentionsIn(html: string): string[] {
  const ids = [...html.matchAll(/<span\b[^>]*\bdata-type="mention"[^>]*>/gi)]
    .map((m) => /\bdata-id="([^"]+)"/i.exec(m[0])?.[1])
    .filter((x): x is string => !!x);
  return [...new Set(ids)];
}

/** A body that starts with a mention, for replying to someone. */
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export function mentionHtml(id: string, label: string): string {
  const esc = escAttr;
  return `<p><span data-type="mention" data-id="${esc(id)}" data-label="${esc(label)}">@${esc(label)}</span> </p>`;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the date. */
export function relTime(iso: string, now = Date.now(), timezone?: string): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: timezone || undefined });
}
