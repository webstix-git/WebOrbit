import JSZip from "jszip";
import { expect, it } from "vitest";
import { normalizeProposalPackage } from "./pptx-package";

it("strips notes parts, missing overrides and folder entries so PowerPoint opens without repair", async () => {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types><Override PartName="/ppt/slides/slide1.xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml"/><Override PartName="/ppt/slideMasters/slideMaster2.xml"/></Types>',
  );
  zip.file("_rels/.rels", "<Relationships/>");
  zip.file("ppt/slides/slide1.xml", "<sld/>");
  zip.file(
    "ppt/slides/_rels/slide1.xml.rels",
    '<Relationships><Relationship Id="rId1" Target="../notesSlides/notesSlide1.xml"/><Relationship Id="rId2" Target="../slideLayouts/slideLayout1.xml"/></Relationships>',
  );
  zip.file("ppt/notesSlides/notesSlide1.xml", "<notes/>");
  zip.file("ppt/notesMasters/notesMaster1.xml", "<nm/>");
  zip.file(
    "ppt/presentation.xml",
    "<p:presentation><p:sldMasterIdLst/><p:notesMasterIdLst><p:notesMasterId/></p:notesMasterIdLst><p:sldIdLst/></p:presentation>",
  );
  const repaired = await JSZip.loadAsync(
    await normalizeProposalPackage(await zip.generateAsync({ type: "arraybuffer" })),
  );
  const names = Object.keys(repaired.files);
  expect(names[0]).toBe("[Content_Types].xml");
  expect(names.some((n) => n.endsWith("/"))).toBe(false);
  expect(names.some((n) => n.includes("notes"))).toBe(false);
  const types = await repaired.file("[Content_Types].xml")!.async("string");
  expect(types).toContain("slide1.xml");
  expect(types).not.toContain("notesMaster");
  expect(types).not.toContain("slideMaster2");
  expect(await repaired.file("ppt/presentation.xml")!.async("string")).not.toContain("notesMaster");
  const rels = await repaired.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
  expect(rels).not.toContain("notesSlide");
  expect(rels).toContain("slideLayout1");
});
