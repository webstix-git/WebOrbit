import { fillPlaceholders } from "./pricing";

export const SLIDE_TYPES = [
  "introduction",
  "overview",
  "product_intro",
  "product_detail",
  "reporting",
  "why_us",
  "investment",
  "monthly_breakdown",
  "thank_you",
  "custom",
] as const;
export type SlideType = (typeof SLIDE_TYPES)[number];

export const SLIDE_LABELS: Record<SlideType, string> = {
  introduction: "Introduction",
  overview: "Overview",
  product_intro: "Product intro",
  product_detail: "Product detail",
  reporting: "Reporting",
  why_us: "Why us",
  investment: "Investment",
  monthly_breakdown: "Monthly breakdown",
  thank_you: "Thank you",
  custom: "Custom",
};

export const PLACEHOLDERS = [
  "{client}",
  "{market}",
  "{campaign}",
  "{rep}",
  "{date}",
  "{product}",
  "{product_description}",
  "{product_details}",
];

export interface SlideTemplate {
  slide_type: SlideType;
  title: string;
  body: string;
  image_path: string | null;
}

export interface SlideRow {
  slide_type: SlideType;
  product_id: string | null;
  title: string;
  body: string;
  image_path: string | null;
  sort_order: number;
}

export interface SlideContext {
  client: string;
  market: string;
  campaign: string;
  rep: string;
  date: string;
  items: { product_id: string | null; product_name: string }[];
  products: { id: string; description: string; details: string }[];
}

/**
 * An estimate's slides from the enabled templates (in order). The product intro/detail pair repeats for every
 * product, at the place of the first product template. A detail body of exactly {product_details} becomes the
 * product's description and details.
 */
export function buildSlides(templates: SlideTemplate[], ctx: SlideContext): SlideRow[] {
  const base = { client: ctx.client, market: ctx.market, campaign: ctx.campaign, rep: ctx.rep, date: ctx.date };
  const productTemplates = templates.filter(
    (t) => t.slide_type === "product_intro" || t.slide_type === "product_detail",
  );
  const rows: SlideRow[] = [];
  let productsAdded = false;
  for (const t of templates) {
    if (t.slide_type === "product_intro" || t.slide_type === "product_detail") {
      if (productsAdded) continue;
      productsAdded = true;
      for (const it of ctx.items) {
        const p = ctx.products.find((x) => x.id === it.product_id);
        const pc = {
          ...base,
          product: it.product_name,
          product_description: p?.description ?? "",
          product_details: p?.details ?? "",
        };
        for (const pt of productTemplates) {
          const body =
            pt.slide_type === "product_detail" && pt.body.trim() === "{product_details}"
              ? [p?.description, p?.details].filter(Boolean).join("\n\n")
              : fillPlaceholders(pt.body, pc);
          rows.push({
            slide_type: pt.slide_type,
            product_id: it.product_id,
            title: fillPlaceholders(pt.title, pc),
            body,
            image_path: pt.image_path,
            sort_order: rows.length,
          });
        }
      }
    } else {
      rows.push({
        slide_type: t.slide_type,
        product_id: null,
        title: fillPlaceholders(t.title, base),
        body: fillPlaceholders(t.body, base),
        image_path: t.image_path,
        sort_order: rows.length,
      });
    }
  }
  return rows;
}
