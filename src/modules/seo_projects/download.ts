import { brandConfig } from "@/platform/brand/brand";
import { api, type Estimate, type Slide } from "./api";
import type { Lookups } from "./data";
import { marketName } from "./data";
import { toPriced } from "./lib/pricing";

/** Build the proposal .pptx in the browser and download it. pptxgenjs and JSZip load only when this runs. */
export async function downloadProposal(e: Estimate, slides: Slide[], lookups: Lookups, client: string) {
  const [{ default: Pptx }, { buildProposalDeck }, { normalizeProposalPackage }] = await Promise.all([
    import("pptxgenjs"),
    import("./lib/pptx"),
    import("./lib/pptx-package"),
  ]);
  const brand = brandConfig(e.brand_id);
  const [artwork, images] = await Promise.all([
    api.artwork(e.brand_id),
    Promise.all(slides.map((s) => api.signedUrl(s.image_path))),
  ]);
  const deck = await buildProposalDeck(
    {
      slides: slides.map((s, i) => ({
        slide_type: s.slide_type,
        title: s.title,
        body: s.body,
        image_url: images[i],
        product_id: s.product_id,
      })),
      items: e.seo_estimate_items.map((i) => ({
        ...toPriced({ ...i, wholesale_price: 0 }),
        product_name: i.product_name,
        product_id: i.product_id,
      })),
      startMonth: e.start_month,
      client,
      market: e.market_id ? marketName(lookups, e.market_id) : "",
      campaign: lookups.campaigns.find((c) => c.id === e.campaign_id)?.name ?? "",
      brandName: brand.name,
      colors: { primary: brand.colors[600], dark: brand.colors[900], accent: brand.accent },
      website: e.domain ?? undefined,
      preparedDate: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
    },
    Pptx,
    artwork,
  );
  const raw = (await deck.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  const clean = await normalizeProposalPackage(raw);
  const blob = new Blob([clean], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${client.replace(/[^\w .-]+/g, "").trim() || "Proposal"} - ${e.code}.pptx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
