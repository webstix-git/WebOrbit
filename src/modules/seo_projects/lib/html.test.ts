import { describe, expect, it } from "vitest";
import { fileSize, isBlank, plainText, preview, safeFileName } from "./html";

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
