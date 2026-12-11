import { describe, expect, it } from "vitest";
import { fileSize, isBlank, mentionHtml, mentionsIn, plainText, relTime, preview, safeFileName } from "./html";

describe("message html helpers", () => {
  it("turns a body into plain text", () => {
    expect(plainText("<p>Hi <strong>Sarah</strong>,</p><p>We published the report &amp; links.</p>")).toBe(
      "Hi Sarah, We published the report & links.",
    );
    expect(plainText("<ul><li>one</li><li>two</li></ul>")).toBe("one two");
  });
  it("cuts previews on a word", () => {
    expect(preview("<p>short</p>")).toBe("short");
    const long = preview(`<p>${"word ".repeat(60)}</p>`, 40);
    expect(long.endsWith("…")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(41);
    expect(long).not.toMatch(/wor…$/);
  });
  it("knows an empty editor", () => {
    expect(isBlank("<p></p>")).toBe(true);
    expect(isBlank("<p> &nbsp; </p>")).toBe(true);
    expect(isBlank("<p>x</p>")).toBe(false);
  });
  it("formats sizes and file names", () => {
    expect(fileSize(900)).toBe("900 B");
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(safeFileName("Report (Oct) – final.pdf")).toBe("Report-Oct-final.pdf");
    expect(safeFileName("???")).toBe("file");
  });
});

describe("mentions", () => {
  it("finds each mentioned person once", () => {
    const html = `<p>Hi <span data-type="mention" data-id="a1" data-label="Dana">@Dana</span> and <span class="mention" data-id="b2" data-type="mention">@Kim</span>, <span data-type="mention" data-id="a1">@Dana</span></p>`;
    expect(mentionsIn(html)).toEqual(["a1", "b2"]);
    expect(mentionsIn("<p>no one</p>")).toEqual([]);
  });
  it("starts a reply with a mention", () => {
    const html = mentionHtml("a1", 'Dr. "Kim" <Lee>');
    expect(mentionsIn(html)).toEqual(["a1"]);
    expect(html).not.toContain("<Lee>");
  });
});

describe("relTime", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  it("says how long ago", () => {
    expect(relTime("2026-12-11T11:59:30Z", now)).toBe("just now");
    expect(relTime("2026-12-11T11:15:00Z", now)).toBe("45 min ago");
    expect(relTime("2026-12-11T07:00:00Z", now)).toBe("5 h ago");
    expect(relTime("2026-12-10T09:00:00Z", now)).toBe("yesterday");
    expect(relTime("2026-12-08T09:00:00Z", now)).toBe("3 days ago");
    expect(relTime("2026-11-20T09:00:00Z", now, "UTC")).toBe("Nov 20");
  });
});
