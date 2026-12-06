# Brands

One codebase builds two sites. `VITE_BRAND` picks the brand at build time.

| `VITE_BRAND` | Site | Config |
| --- | --- | --- |
| `webstix` (default) | crm.webstix.com | `src/brands/webstix/brand.ts`, logo `public/brands/webstix-logo.svg` |
| `midwest` | midwestportal.com | `src/brands/midwest/brand.ts` (**placeholder colours, no logo yet**) |

A brand config holds the company name, product name, site host, logo, support email and the `brand-50…900`
colour scale. `applyBrand()` (called in `main.tsx`) writes the colours to CSS variables, so every `brand-*`
Tailwind class follows the site. It also sets the page title and favicon.

Rules:

- Modules never contain brand names, colours, domains or logos. Import `brand` from `@/platform/brand/brand`.
- Use `brand-*` classes for the accent colour and `ink-*` for greys.
- Emails (P3) are branded by the **record's** brand, not the site: a Midwest ticket answered from
  crm.webstix.com still sends a Midwest-branded email.

To finish Midwest branding: add `public/brands/midwest-logo.svg`, set `logo` and replace `colors` in
`src/brands/midwest/brand.ts`.
