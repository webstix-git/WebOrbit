import type { BrandId } from "@/platform/types";

export interface BrandConfig {
  id: BrandId;
  /** Company name, used in copy and emails. */
  name: string;
  /** Name of the app on this site (browser title, login heading). */
  productName: string;
  siteHost: string;
  /** Logo URL under /public, or null to show a text wordmark. */
  logo: string | null;
  /** True when the logo is made for a dark background (sidebar). */
  logoOnDark: boolean;
  supportEmail: string;
  /** Mark for dark surfaces (sidebar), shown with `name` beside it. Overrides the white-chip fallback. */
  markOnDark?: string;
  /** Name beside the mark in the sidebar, and a second line under it (default: `name`, none). */
  sidebarName?: string;
  sidebarTagline?: string;
  /** Small square mark for the favicon (falls back to `logo`). */
  mark?: string;
  /** Second brand colour (Tailwind `accent`): thin stripes and highlights, never large areas. */
  accent: string;
  /** brand-50..900; written to CSS variables so every `brand-*` Tailwind class follows the brand. */
  colors: Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900, string>;
}
