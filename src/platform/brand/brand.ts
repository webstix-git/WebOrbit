import type { BrandConfig } from "./types";
import webstix from "@/brands/webstix/brand";
import midwest from "@/brands/midwest/brand";

const brands = { webstix, midwest } as const;

/** The brand this build is for. Set at build time with VITE_BRAND (docs/engineering/brands.md). */
export const brand: BrandConfig = brands[(import.meta.env.VITE_BRAND as keyof typeof brands) ?? "webstix"] ?? webstix;

/** Apply the brand to the document: colours, title, favicon, data-brand attribute. */
export function applyBrand(b: BrandConfig = brand) {
  const root = document.documentElement;
  root.dataset.brand = b.id;
  for (const [shade, hex] of Object.entries(b.colors)) root.style.setProperty(`--color-brand-${shade}`, hex);
  document.title = b.productName;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon && b.logo) icon.href = b.logo;
}
