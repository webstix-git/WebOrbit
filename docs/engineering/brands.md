# Brands

One codebase builds two sites. `VITE_BRAND` picks the brand at build time.

| `VITE_BRAND`        | Site                        | Config                                                                                                      |
| ------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `webstix` (default) | crm.webstix.com             | `src/brands/webstix/brand.ts`, logo `public/brands/webstix-logo.svg`                                        |
| `midwest`           | app.midwestfamilyportal.com | `src/brands/midwest/brand.ts`, logo `public/brands/midwest-logo.png`, mark `public/brands/midwest-mark.svg` |

A brand config holds the company name, product name, site host, logo, optional square `mark` (favicon),
support email, the `brand-50…900` colour scale and an `accent` colour.

| Brand   | `brand-600` (primary) | `accent`           |
| ------- | --------------------- | ------------------ |
| Webstix | red `#a51e22`         | charcoal `#231f20` |
| Midwest | navy `#376090`        | gold `#DBB261`     |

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

## Brand look (theme layer)

Each brand can also change the _look_ of shared components without touching them. Components use look tokens and
`ui-*` classes defined in `src/index.css` (`ui-canvas`, `ui-card`, `ui-sidebar-wrap`/`ui-sidebar`, `ui-nav-link`,
`ui-topbar`, `ui-h1`, `ui-total`, `--ui-control-h`, `--ui-control-radius`, `--ui-content-max`, `--font-display`).
The defaults are the Webstix look. A brand file overrides them for `<html data-brand="…">`:

- **Midwest** (`src/brands/midwest/theme.css`, from the MWF dashboard kit): Libre Franklin, cool inks (`#0F1A2A`
  text, `#4F5A69` help text), the kit's status colours for badges, a calm gradient canvas, glass cards (22px radius),
  44px controls (14px radius), a floating 288px navy glass sidebar with a white pill for the current page, 38px
  headings, content up to 1480px, gold focus ring. Gold means "needs you" only, never decoration.
- **Webstix**: unchanged.

We take the kit's _look_ only; behaviour stays WebOrbit's ([ui-standards.md](ui-standards.md)). When a component
needs a value that differs by brand, add a token here, never `if (brand.id === …)`. Never put a utility class on a
component for something a token controls (utilities beat the theme layer).

`markOnDark` (optional) is a mark drawn for dark surfaces; the sidebar shows it with the brand name (Midwest uses the
inverse MWF mark).

The Midwest wordmark is a 210×80 PNG; a vector (SVG) version of the full wordmark would look sharper on
high-resolution screens and can replace it without code changes.
