-- =============================================================================
-- SEO orders are called Projects on screen (2026-12-11), so their numbers read PRJ-… instead of ORD-….
-- Same sequence, same number; only the prefix changes. The table keeps its name (seo_orders).
-- =============================================================================

alter table public.seo_orders alter column code set default ('PRJ-' || nextval('public.seo_order_seq'));
update public.seo_orders set code = 'PRJ-' || substr(code, 5) where code like 'ORD-%';
