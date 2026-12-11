import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { describe, expect, it } from "vitest";
import { buildProposalDeck, proposalDate, referencePage, type ProposalOptions } from "./pptx";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==";
const items = [300, 2300].map((retail_price, i) => ({
  retail_price,
  wholesale_price: 0,
  quantity: 1,
  term_months: 12,
  start_offset: 0,
  billing_type: "monthly" as const,
  product_name: i ? "Organic Standard" : "LocalOne",
  product_id: String(i + 1),
}));
const slide = (slide_type: string, title: string, body = "", product_id?: string) => ({
  slide_type,
  title,
  body,
  image_url: null,
  product_id,
});
const opts: ProposalOptions = {
  slides: [
    slide("introduction", "Introduction"),
    slide("overview", "Overview", "Editable business overview"),
    slide("product_intro", "Local SEO", "Intro", "1"),
    slide("product_detail", "LocalOne", "Desc\n\nFeature", "1"),
    slide("product_intro", "Organic SEO", "Intro", "2"),
    slide("product_detail", "Organic Standard", "Desc", "2"),
    slide("reporting", "Reporting", "Copy"),
    slide("why_us", "Why us", "Reasons"),
    slide("investment", "Investment"),
    slide("monthly_breakdown", "Monthly breakdown"),
    slide("thank_you", "Thank you"),
  ],
  items,
  startMonth: "2026-11-01",
  client: "Badger Smiles Test",
  market: "La Crosse",
  campaign: "SEO",
  brandName: "Test Brand",
  colors: { primary: "#376090", dark: "#152942", accent: "#DBB261" },
  preparedDate: "November 18, 2026",
};

async function slidesOf(artwork: string[] | null) {
  const deck = await buildProposalDeck(opts, PptxGenJS, artwork);
  const zip = await JSZip.loadAsync((await deck.write({ outputType: "arraybuffer" })) as ArrayBuffer);
  return (n: number) => zip.file(`ppt/slides/slide${n}.xml`)!.async("string");
}

describe("proposal PowerPoint", () => {
  it("uses the approved term dates and layouts", () => {
    expect(proposalDate("2026-11", 0)).toBe("11/01/2026");
    expect(proposalDate("2026-11", 11, true)).toBe("10/31/2027");
    expect(referencePage("product_detail", "LocalOne", 0)).toBe(3);
    expect(referencePage("product_detail", "Organic Standard", 1)).toBe(5);
  });
  it("approved design: client copy and retail prices are editable text over the artwork", async () => {
    const slideXml = await slidesOf(Array(11).fill(png));
    expect(await slideXml(1)).toContain("Badger Smiles");
    expect(await slideXml(2)).toContain("Editable business overview");
    expect(await slideXml(9)).toContain("$31,200.00");
    expect(await slideXml(11)).toContain("by Test Brand La Crosse");
  });
  it("plain layout without artwork: same content in native text and tables", async () => {
    const slideXml = await slidesOf(null);
    expect(await slideXml(1)).toContain("Badger Smiles Test");
    expect(await slideXml(9)).toContain("$31,200.00");
    expect(await slideXml(10)).toContain("November 2026");
    expect(await slideXml(10)).toContain("$2,600.00");
  });
});
