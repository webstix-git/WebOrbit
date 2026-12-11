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
