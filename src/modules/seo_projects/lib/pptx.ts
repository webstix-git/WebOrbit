import type PptxGenJS from "pptxgenjs";
import { estimateTotals, lineTotal, money, monthlyBreakdown, type PricedItem } from "./pricing";

/**
 * The proposal PowerPoint (ported from the MWF Estimator's proposal-reference.ts).
 *  - With the brand's 11 artwork pages: the approved design. Artwork is a full-bleed background per page; client text,
 *    prices, tables and the donut are native, editable PowerPoint text and shapes.
 *  - Without artwork (WebStix today, or Midwest until the artwork is uploaded): a clean layout in the brand's colours.
 * Coordinates are in the approved design's 960 × 540 point units.
 */
export type ProposalItem = PricedItem & { product_name: string; product_id?: string | null };
export interface ProposalSlide {
  slide_type: string;
  title: string;
  body: string;
  /** A data: URL or a signed URL; loaded into the file. */
  image_url: string | null;
  product_id?: string | null;
}
export interface ProposalOptions {
  slides: ProposalSlide[];
  items: ProposalItem[];
  startMonth: string;
  client: string;
  market: string;
  campaign: string;
  brandName: string;
  /** Plain layout colours (hex, with #). */
  colors: { primary: string; dark: string; accent: string };
  preparedDate?: string;
  website?: string;
}
type PptxConstructor = typeof PptxGenJS;
type Pptx = InstanceType<PptxConstructor>;

const FONT = "Libre Franklin";
// Colours and coordinates are copied from the approved proposal.
const C = {
  ink: "#14294A",
  gold: "#DCB362",
  navy: "#376292",
  white: "#FFFFFF",
  text: "#1C2B3D",
  muted: "#5D6A7A",
  pale: "#C5D3E4",
  line: "#DCE3EC",
};
const u = (points: number) => points / 72;
const hex = (color: string) => color.replace("#", "");

/** Number of artwork pages the approved design uses. */
export const ARTWORK_PAGES = 11;

export function proposalDate(start: string, offset: number, end = false) {
  const [year = 2026, month = 1] = start.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1 + offset + (end ? 1 : 0), end ? 0 : 1));
  return d.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: "UTC" });
}

export function referencePage(type: string, itemName = "", ordinal = 0) {
  if (type === "product_intro") return /organic/i.test(itemName) || ordinal > 0 ? 4 : 2;
  if (type === "product_detail") return /organic/i.test(itemName) || ordinal > 0 ? 5 : 3;
  return (
    (
      {
        introduction: 0,
        overview: 1,
        reporting: 6,
        why_us: 7,
        investment: 8,
        monthly_breakdown: 9,
        thank_you: 10,
        custom: 1,
      } as Record<string, number>
    )[type] ?? 1
  );
}

const normalizeAngle = (value: number) => Math.round((((value % 360) + 360) % 360) * 100) / 100;

async function toDataUrl(url: string) {
  if (url.startsWith("data:")) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load proposal artwork (${response.status})`);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(new Error("Unable to read proposal artwork")));
    reader.readAsDataURL(blob);
  });
}

async function imageSize(url: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/** Build the approved deck with native, editable PowerPoint text and shapes over PDF-derived artwork. */
async function buildReferenceDeck(opts: ProposalOptions, Pptx: PptxConstructor, backgrounds: string[]) {
  const schedule = monthlyBreakdown(opts.items);
  const totals = estimateTotals(opts.items);
  const term = `${proposalDate(opts.startMonth, 0)} – ${proposalDate(opts.startMonth, Math.max(0, schedule.length - 1), true)}`;
  const measure =
    typeof document !== "undefined" && typeof FontFace !== "undefined"
      ? document.createElement("canvas").getContext("2d")
      : null;
  const pptx = new Pptx();
  pptx.defineLayout({ name: "MWF_REFERENCE", width: 13.333333, height: 7.5 });
  pptx.layout = "MWF_REFERENCE";
  pptx.author = opts.brandName;
  pptx.company = opts.brandName;
  pptx.subject = `${opts.client} proposal`;
  pptx.title = `${opts.client} · Proposal`;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  for (let si = 0; si < opts.slides.length; si++) {
    const s = opts.slides[si];
    const slide = pptx.addSlide();
    const ordinal = opts.slides.slice(0, si).filter((x) => x.slide_type === s.slide_type).length;
    const item = opts.items.find((it) => it.product_id && it.product_id === s.product_id) ?? opts.items[ordinal];
    const page = referencePage(s.slide_type, item?.product_name, ordinal);
    const background = backgrounds[page];
    if (!background) throw new Error("Missing proposal artwork");
    slide.addImage({ data: background, x: 0, y: 0, w: 13.333333, h: 7.5, altText: "Approved proposal artwork" });

    function text(
      value: string,
      x: number,
      y: number,
      w: number,
      h: number,
      size: number,
      color = C.text,
      weight = 400,
      align: "left" | "right" | "center" = "left",
    ) {
      if (!value || w <= 0 || h <= 0) return;
      let f = size;
      const leading = size > 30 ? 1 : 1.3;
      if (measure) {
        let lines: string[] = [];
        while (f >= 7) {
          measure.font = `${weight} ${f}px '${FONT}'`;
          lines = [];
          for (const para of value.split("\n")) {
            let line = "";
            for (const word of para.split(/\s+/)) {
              const next = line ? `${line} ${word}` : word;
              if (measure.measureText(next).width > w && line) {
                lines.push(line);
                line = word;
              } else line = next;
            }
            lines.push(line);
          }
          if (lines.length * f * leading <= h && lines.every((line) => measure.measureText(line).width <= w)) break;
          f -= 0.5;
        }
      }
      slide.addText(value, {
        x: u(x),
        y: u(y),
        w: u(w),
        h: u(h),
        margin: 0,
        fontFace: FONT,
        fontSize: Math.max(7, f),
        bold: weight >= 600,
        color: hex(color),
        align,
        valign: "top",
        fit: "shrink",
        breakLine: false,
        isTextBox: true,
        lineSpacingMultiple: leading,
        paraSpaceBefore: 0,
        paraSpaceAfter: 0,
      });
    }

    function rect(x: number, y: number, w: number, h: number, color: string) {
      slide.addShape(pptx.ShapeType.rect, {
        x: u(x),
        y: u(y),
        w: u(w),
        h: u(Math.max(0.1, h)),
        fill: { color: hex(color) },
        line: { color: hex(color), transparency: 100 },
      });
    }

    const body = s.body.trim();
    if (page === 0) {
      const words = opts.client.split(/\s+/);
      const split = Math.max(1, Math.ceil(words.length / 2));
      text(words.slice(0, split).join(" "), 63, 260, 540, 73, 78, C.white, 800);
      text(words.slice(split).join(" "), 63, 330, 540, 76, 78, C.gold, 800);
      text(
        opts.preparedDate ?? new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        63,
        470,
        140,
        22,
        14.25,
        C.white,
      );
      text(term, 214, 470, 198, 22, 14.25, C.white);
      text(opts.website ?? "", 427, 470, 176, 22, 14.25, C.white);
      text(money(totals.contractTotal).replace(/\.00$/, ""), 703, 411, 176, 40, 39, C.ink, 800);
      text(`${opts.campaign} · ${schedule.length} months`, 703, 456, 176, 28, 10.875, C.text);
    } else if (page === 1) {
      const parts = body.split(/\n\s*\n/);
      text(parts[0] ?? "", 54, 217, 390, 235, 16.5);
      rect(628, 88, 266, 96, C.white);
      rect(628, 235, 266, 72, C.white);
      rect(628, 378, 266, 86, C.navy);
      text(parts[1] ?? "", 633, 92, 258, 104, 12.75);
      text(parts[2] ?? "", 633, 239, 258, 78, 12.75);
      text(parts[3] ?? "", 633, 382, 258, 88, 13.875, C.white);
    } else if (page === 2 || page === 4) {
      const category = page === 2 ? "Local SEO" : "Organic SEO";
      text(
        s.title && s.title !== s.slide_type ? s.title.toUpperCase() : category.toUpperCase(),
        54,
        171,
        516,
        65,
        63,
        C.ink,
        800,
      );
      text(body, 54, 250, 421, 65, 15.75);
    } else if (page === 6 || page === 7) {
      text(
        s.title && s.title !== s.slide_type ? s.title.toUpperCase() : page === 6 ? "REPORTING" : "WHY US?",
        54,
        page === 6 ? 141 : 127,
        page === 6 ? 324 : 516,
        59,
        page === 6 ? 52.5 : 57,
        page === 6 ? C.white : C.ink,
        800,
      );
      text(
        body,
        54,
        page === 6 ? 213 : 198,
        page === 6 ? 324 : 516,
        page === 6 ? 64 : 45,
        page === 6 ? 16.5 : 14.25,
        page === 6 ? C.white : C.text,
      );
    } else if (page === 3 || page === 5) {
      const category = page === 3 ? "Local SEO" : "Organic SEO";
      text(`${String(ordinal + 1).padStart(2, "0")}   ${category.toUpperCase()}`, 324, 67, 310, 15, 9.75, C.navy, 700);
      text(item?.product_name ?? s.title, 324, 110, 558, 72, 69, C.ink, 800);
      const parts = body.split(/\n\s*\n/);
      text(parts[0] ?? "", 324, 194, 558, 106, 14.625);
      const features = (parts.slice(1).join("\n") || "").split("\n").filter(Boolean);
      features.forEach((feature, i) => {
        if (i >= 4) return;
        const x = page === 3 ? 352 + (i % 2) * 178 : 352;
        const y = page === 3 ? 333 + Math.floor(i / 2) * 83 : 318 + i * 48;
        const w = page === 3 && i % 2 === 0 ? 136 : page === 3 ? 146 : 292;
        text(feature.replace(/^[-•]\s*/, ""), x, y, w, page === 3 ? 40 : 38, 12.75, C.ink, 600);
      });
      text(money(item ? lineTotal(item) : 0), 702, 345, 180, 39, 37.5, C.white, 800);
      text(
        item
          ? `${proposalDate(opts.startMonth, item.start_offset)} – ${proposalDate(opts.startMonth, item.start_offset + (item.billing_type === "one_time" ? 0 : item.term_months - 1), true)}`
          : term,
        702,
        439,
        184,
        23,
        12.75,
        C.white,
      );
      text(`${String(ordinal + 1).padStart(2, "0")} · ${category.toUpperCase()}`, 33, 438, 205, 14, 8.25, C.gold, 700);
    } else if (page === 8) {
      text(money(totals.contractTotal), 54, 393, 287, 68, 63, C.white, 800);
      text(`USD · ${term}`, 54, 464, 287, 22, 12.75, C.pale);
      text("MEDIA MIX", 550, 135, 340, 22, 16.5, C.ink, 800);
      text(
        `${opts.campaign}: ${money(totals.contractTotal)} USD — ${opts.items.length} solutions.`,
        550,
        162,
        345,
        48,
        12.75,
        C.muted,
      );
      const topItems = opts.items.toSorted((a, b) => lineTotal(b) - lineTotal(a));
      let angle = -90;
      topItems.forEach((it, i) => {
        const portion = totals.contractTotal ? lineTotal(it) / totals.contractTotal : 0;
        const end = angle + portion * 360;
        if (portion >= 0.9999) {
          slide.addShape(pptx.ShapeType.ellipse, {
            x: u(396.9),
            y: u(117.9),
            w: u(127.2),
            h: u(127.2),
            fill: { color: hex(i % 2 ? C.gold : C.navy) },
            line: { color: hex(i % 2 ? C.gold : C.navy), transparency: 100 },
          });
          slide.addShape(pptx.ShapeType.ellipse, {
            x: u(412.5),
            y: u(133.5),
            w: u(96),
            h: u(96),
            fill: { color: hex(C.white) },
            line: { color: hex(C.white), transparency: 100 },
          });
        } else if (portion > 0) {
          slide.addShape(pptx.ShapeType.blockArc, {
            x: u(396.9),
            y: u(117.9),
            w: u(127.2),
            h: u(127.2),
            angleRange: [normalizeAngle(angle), normalizeAngle(end)],
            arcThicknessRatio: 0.245,
            fill: { color: hex(i % 2 ? C.gold : C.navy) },
            line: { color: hex(i % 2 ? C.gold : C.navy), transparency: 100 },
          });
        }
        angle = end;
      });
      text("100%", 413, 170, 95, 33, 24, C.ink, 800, "center");
      text(opts.campaign, 420, 200, 83, 15, 8.25, C.muted, 700, "center");
      let x = 550;
      topItems.forEach((it, i) => {
        const fraction = totals.contractTotal ? lineTotal(it) / totals.contractTotal : 0;
        rect(x, 211, 355 * fraction, 12, i % 2 ? C.gold : C.navy);
        x += 355 * fraction;
      });
      text(
        topItems
          .map(
            (it) =>
              `${it.product_name} · ${(totals.contractTotal ? (lineTotal(it) / totals.contractTotal) * 100 : 0).toFixed(1)}%`,
          )
          .join("   "),
        550,
        234,
        355,
        40,
        10.875,
      );
      const rh = Math.min(44, 125 / Math.max(1, opts.items.length));
      text("PRODUCT", 400, 315, 220, 16, 8.25, C.muted, 700);
      text("DATES", 644, 315, 160, 16, 8.25, C.muted, 700);
      text("BUDGET", 807, 315, 99, 16, 8.25, C.muted, 700, "right");
      opts.items.forEach((it, i) => {
        const y = 348 + i * rh;
        text(it.product_name, 415, y, 220, rh - 3, 15, C.ink, 700);
        text(
          `${proposalDate(opts.startMonth, it.start_offset)} – ${proposalDate(opts.startMonth, it.start_offset + (it.billing_type === "one_time" ? 0 : it.term_months - 1), true)}`,
          644,
          y,
          160,
          rh - 3,
          10.5,
        );
        text(money(lineTotal(it)), 807, y, 99, rh - 3, 15, C.ink, 800, "right");
        rect(400, y + rh - 6, 506, 1, C.line);
      });
      text("TOTAL · USD", 400, 444, 180, 25, 10, C.ink, 800);
      text(money(totals.contractTotal), 680, 439, 226, 31, 22.5, C.navy, 800, "right");
    } else if (page === 9) {
      text(
        opts.items.map((it) => `${it.product_name}  ${money(it.retail_price * it.quantity)}`).join("   ") +
          `   PER MONTH ${money(totals.monthly)}`,
        540,
        55,
        368,
        51,
        17,
        C.ink,
        700,
      );
      const half = Math.ceil(schedule.length / 2);
      const rowH = Math.min(33, 215 / Math.max(1, half));
      [schedule.slice(0, half), schedule.slice(half)].forEach((col, ci) => {
        const left = 54 + ci * 447;
        const widths = [135, ...opts.items.map(() => 270 / (opts.items.length + 1)), 270 / (opts.items.length + 1)];
        let x = left;
        ["MONTH", ...opts.items.map((it) => it.product_name.toUpperCase()), "TOTAL"].forEach((label, i) => {
          const w = widths[i] ?? 60;
          text(label, x, 198, w - 4, 17, 7.875, C.muted, 700, i ? "right" : "left");
          x += w;
        });
        col.forEach((row, ri) => {
          const y = 225 + ri * rowH;
          const [yy = 2026, mm = 1] = opts.startMonth.split("-").map(Number);
          const month = new Date(Date.UTC(yy, mm - 1 + row.index, 1)).toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          });
          const values = [
            month,
            ...opts.items.map((it) => money(monthlyBreakdown([it]).find((r) => r.index === row.index)?.retail ?? 0)),
            money(row.retail),
          ];
          let tx = left;
          values.forEach((v, vi) => {
            const w = widths[vi] ?? 60;
            text(
              v,
              tx,
              y,
              w - 4,
              rowH - 4,
              12,
              C.ink,
              vi === 0 || vi === values.length - 1 ? 700 : 400,
              vi ? "right" : "left",
            );
            tx += w;
          });
          rect(left, y + rowH - 5, 405, 0.7, C.line);
        });
      });
      text(
        `${schedule.length} months · ${money(totals.contractTotal)} USD total. Monthly amounts reflect each product's billing schedule.`,
        54,
        478,
        850,
        17,
        9.375,
        C.muted,
      );
    } else if (page === 10) {
      text(
        `Prepared for ${opts.client} by ${opts.brandName}${opts.market ? ` ${opts.market}` : ""}`,
        63,
        450,
        760,
        25,
        16.5,
        C.pale,
      );
      text(opts.website ?? "", 63, 477, 760, 16, 9.75, C.gold, 700);
    }
    if (s.image_url) {
      const customImage = await toDataUrl(s.image_url);
      const dimensions = await imageSize(customImage);
      const box =
        page === 2 || page === 4
          ? [510, 45, 320, 235]
          : page === 6
            ? [480, 45, 480, 265]
            : page === 7
              ? [667, 0, 293, 247]
              : [0, 0, 270, 540];
      const [x = 0, y = 0, w = 270, h = 540] = box;
      slide.addImage({
        data: customImage,
        x: u(x),
        y: u(y),
        w: u(dimensions.width),
        h: u(dimensions.height),
        sizing: { type: "cover", w: u(w), h: u(h) },
        altText: `${s.title} image`,
      });
    }
    if (page > 0 && page < 10) {
      const dark = [2, 4, 6].includes(page);
      text(
        `${opts.client.toUpperCase()} · PROPOSAL`,
        [3, 5].includes(page) ? 324 : page === 8 ? 400 : 54,
        510,
        page === 8 ? 400 : 450,
        12,
        8.25,
        page === 6 ? C.pale : C.muted,
        600,
      );
      text(
        `${String(si + 1).padStart(2, "0")} / ${String(opts.slides.length).padStart(2, "0")}`,
        850,
        510,
        55,
        13,
        8.25,
        dark ? C.white : C.ink,
        700,
        "right",
      );
    }
  }
  return pptx;
}

/** Build the deck: the approved design when all artwork pages are given, else the plain branded layout. */
export async function buildProposalDeck(
  opts: ProposalOptions,
  Pptx: PptxConstructor,
  artwork: string[] | null,
): Promise<Pptx> {
  if (artwork && artwork.length >= ARTWORK_PAGES && artwork.every(Boolean))
    return buildReferenceDeck(opts, Pptx, artwork);
  return buildPlainDeck(opts, Pptx);
}

function itemDates(opts: ProposalOptions, it: ProposalItem) {
  const last = it.start_offset + (it.billing_type === "one_time" ? 0 : it.term_months - 1);
  return `${proposalDate(opts.startMonth, it.start_offset)} – ${proposalDate(opts.startMonth, last, true)}`;
}

/** The plain layout: white slides, a brand-coloured band, native text and tables. */
async function buildPlainDeck(opts: ProposalOptions, Pptx: PptxConstructor): Promise<Pptx> {
  const schedule = monthlyBreakdown(opts.items);
  const totals = estimateTotals(opts.items);
  const term = schedule.length
    ? `${proposalDate(opts.startMonth, 0)} – ${proposalDate(opts.startMonth, schedule.length - 1, true)}`
    : "";
  const P = hex(opts.colors.primary);
  const D = hex(opts.colors.dark);
  const A = hex(opts.colors.accent);
  const pptx = new Pptx();
  pptx.defineLayout({ name: "PROPOSAL", width: 13.333333, height: 7.5 });
  pptx.layout = "PROPOSAL";
  pptx.author = opts.brandName;
  pptx.company = opts.brandName;
  pptx.subject = `${opts.client} proposal`;
  pptx.title = `${opts.client} · Proposal`;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const head = { fontFace: FONT, bold: true, color: D, margin: 0 } as const;
  const body = { fontFace: FONT, color: "333333", margin: 0, valign: "top", fit: "shrink" } as const;
  const cell = (text: string, opt: Record<string, unknown> = {}) => ({
    text,
    options: { fontFace: FONT, fontSize: 11, color: "333333", ...opt },
  });

  for (let si = 0; si < opts.slides.length; si++) {
    const s = opts.slides[si];
    const slide = pptx.addSlide();
    const item = opts.items.find((it) => it.product_id && it.product_id === s.product_id);
    if (s.slide_type === "introduction") {
      slide.background = { color: D };
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 6.9,
        w: 13.333333,
        h: 0.6,
        fill: { color: A },
        line: { color: A },
      });
      slide.addText(opts.client, {
        ...head,
        x: 0.8,
        y: 2.2,
        w: 11.5,
        h: 1.6,
        fontSize: 48,
        color: "FFFFFF",
        fit: "shrink",
      });
      slide.addText(s.title, { ...body, x: 0.8, y: 3.9, w: 11.5, h: 0.6, fontSize: 20, color: A });
      slide.addText(s.body, { ...body, x: 0.8, y: 4.6, w: 8, h: 1.2, fontSize: 14, color: "FFFFFF" });
      slide.addText(`${money(totals.contractTotal)} · ${term}`, {
        ...body,
        x: 0.8,
        y: 6.0,
        w: 11.5,
        h: 0.5,
        fontSize: 14,
        color: "FFFFFF",
      });
      continue;
    }
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333333, h: 0.18, fill: { color: P }, line: { color: P } });
    slide.addText(s.title || s.slide_type, { ...head, x: 0.8, y: 0.6, w: 11.7, h: 0.9, fontSize: 32, fit: "shrink" });
    if (s.slide_type === "investment") {
      const rows = [
        [
          cell("Product", { bold: true, color: D }),
          cell("Dates", { bold: true, color: D }),
          cell("Budget", { bold: true, color: D, align: "right" }),
        ],
        ...opts.items.map((it) => [
          cell(it.product_name),
          cell(itemDates(opts, it)),
          cell(money(lineTotal(it)), { align: "right" }),
        ]),
        [
          cell("Total · USD", { bold: true }),
          cell(term),
          cell(money(totals.contractTotal), { bold: true, color: P, align: "right" }),
        ],
      ];
      slide.addTable(rows, {
        x: 0.8,
        y: 1.8,
        w: 11.7,
        colW: [5.5, 4, 2.2],
        border: { type: "solid", color: "DDDDDD", pt: 0.5 },
      });
    } else if (s.slide_type === "monthly_breakdown") {
      const rows = [
        [
          cell("Month", { bold: true, color: D }),
          ...opts.items.map((it) => cell(it.product_name, { bold: true, color: D, align: "right" })),
          cell("Total", { bold: true, color: D, align: "right" }),
        ],
        ...schedule.map((row) => [
          cell(proposalMonth(opts.startMonth, row.index)),
          ...opts.items.map((it) => cell(money(monthlyBreakdown([it])[row.index]?.retail ?? 0), { align: "right" })),
          cell(money(row.retail), { bold: true, align: "right" }),
        ]),
      ];
      slide.addTable(rows, {
        x: 0.8,
        y: 1.7,
        w: 11.7,
        fontSize: schedule.length > 14 ? 8 : 10,
        autoPage: false,
        border: { type: "solid", color: "DDDDDD", pt: 0.5 },
      });
    } else {
      const text =
        item && s.slide_type === "product_detail"
          ? `${s.body}\n\n${money(lineTotal(item))} · ${itemDates(opts, item)}`
          : s.body;
      slide.addText(text, { ...body, x: 0.8, y: 1.8, w: s.image_url ? 6.6 : 11.7, h: 4.8, fontSize: 16 });
      if (s.image_url) {
        const dims = await imageSize(s.image_url);
        slide.addImage({
          data: s.image_url,
          x: 7.8,
          y: 1.8,
          w: dims.width / 72,
          h: dims.height / 72,
          sizing: { type: "contain", w: 4.7, h: 4.8 },
        });
      }
    }
    slide.addText(`${opts.client.toUpperCase()} · PROPOSAL`, {
      ...body,
      x: 0.8,
      y: 7.0,
      w: 8,
      h: 0.3,
      fontSize: 9,
      color: "777777",
    });
    slide.addText(`${String(si + 1).padStart(2, "0")} / ${String(opts.slides.length).padStart(2, "0")}`, {
      ...body,
      x: 11.3,
      y: 7.0,
      w: 1.2,
      h: 0.3,
      fontSize: 9,
      align: "right",
      color: "777777",
    });
  }
  return pptx;
}

function proposalMonth(start: string, offset: number) {
  const [y = 2026, m = 1] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
