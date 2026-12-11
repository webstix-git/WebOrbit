import JSZip from "jszip";

const dropNotesRels = (xml: string) =>
  xml.replace(/<Relationship\b[^>]*Target="[^"]*notes(Master|Slide)[^"]*"[^>]*\/>/g, "");

/**
 * Fix known PptxGenJS package defects before download, so PowerPoint (especially on macOS) opens the file without a
 * repair prompt: drop speaker-notes parts, drop content-type entries for missing parts, and rebuild the zip with
 * [Content_Types].xml first and no folder entries. (Ported from the MWF Estimator.)
 */
export async function normalizeProposalPackage(data: ArrayBuffer): Promise<ArrayBuffer> {
  const src = await JSZip.loadAsync(data);
  const files = new Map<string, string | Uint8Array>();
  for (const [path, entry] of Object.entries(src.files)) {
    if (entry.dir || /^ppt\/notes(Masters|Slides)\//.test(path)) continue;
    files.set(path, /\.(xml|rels)$/.test(path) ? await entry.async("string") : await entry.async("uint8array"));
  }
  const edit = (path: string, fn: (xml: string) => string) => {
    const xml = files.get(path);
    if (typeof xml === "string") files.set(path, fn(xml));
  };
  for (const path of files.keys()) if (path.endsWith(".rels")) edit(path, dropNotesRels);
  edit("ppt/presentation.xml", (xml) =>
    xml.replace(/<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/, "").replace(/<p:notesMasterIdLst\/>/, ""),
  );
  edit("[Content_Types].xml", (xml) =>
    xml.replace(/<Override\b[^>]*PartName="([^"]+)"[^>]*\/>/g, (tag, path: string) =>
      files.has(path.replace(/^\//, "")) ? tag : "",
    ),
  );
  const out = new JSZip();
  const ordered = [
    "[Content_Types].xml",
    "_rels/.rels",
    ...[...files.keys()].filter((p) => p !== "[Content_Types].xml" && p !== "_rels/.rels"),
  ];
  for (const path of ordered) {
    const content = files.get(path);
    if (content !== undefined) out.file(path, content, { createFolders: false });
  }
  return out.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
