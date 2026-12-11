import DOMPurify from "dompurify";

// Links in messages open in a new tab and never hand the page to the other site.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("href")) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer nofollow");
  }
});

const ALLOWED_TAGS = ["p", "br", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li", "blockquote", "h2", "h3", "code", "pre", "hr", "span"];

/** Clean message HTML: only the formatting the editor makes; no scripts, styles, event handlers or images. */
// Only @mention spans keep their data (and get the ui-mention style); no other element keeps class or data-*.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  const mention = node.tagName === "SPAN" && node.getAttribute("data-type") === "mention";
  for (const a of ["class", "data-type", "data-id", "data-label"]) if (!mention) node.removeAttribute(a);
  if (mention) node.setAttribute("class", "ui-mention");
});

export function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ["href", "target", "rel", "class", "data-type", "data-id", "data-label"],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:)/i,
  });
}
