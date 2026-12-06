# Brands

One codebase builds two sites. `VITE_BRAND` picks the brand at build time.

| `VITE_BRAND`        | Site              | Config                                                                                                      |
| ------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `webstix` (default) | crm.webstix.com   | `src/brands/webstix/brand.ts`, logo `public/brands/webstix-logo.svg`                                        |
| `midwest`           | midwestportal.com | `src/brands/midwest/brand.ts`, logo `public/brands/midwest-logo.png`, mark `public/brands/midwest-mark.svg` |

A brand config holds the company name, product name, site host, logo, optional square `mark` (favicon),
support email, the `brand-50…900` colour scale and an `accent` colour.

| Brand   | `brand-600` (primary) | `accent`           |
| ------- | --------------------- | ------------------ |
| WebStix | red `#a51e22`         | charcoal `#231f20` |
| Midwest | navy `#2e4b6e`        | gold `#dcb46e`     |

`accent` is for thin stripes and highlights only (e.g. the top edge of the login card and customer header),
never large areas or text. `applyBrand()` (called in `main.tsx`) writes the colours to CSS variables, so every `brand-*`
Tailwind class follows the site. It also sets the page title and favicon.

Rules:

- Modules never contain brand names, colours, domains or logos. Import `brand` from `@/platform/brand/brand`.
- Use `brand-*` classes for the accent colour and `ink-*` for greys.
- Emails (P3) are branded by the **record's** brand, not the site: a Midwest ticket answered from
  crm.webstix.com still sends a Midwest-branded email.

`logoOnDark` says which background the logo file is drawn for. `BrandLogo` puts it on a charcoal or white chip
when it is shown on the other kind of background (e.g. the Midwest wordmark on the dark staff sidebar).

The Midwest wordmark is a 210×80 PNG; a vector (SVG) version of the full wordmark would look sharper on
high-resolution screens and can replace it without code changes.
