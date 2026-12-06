-- Dev/demo data only (npm run db:seed). Never run on production.
-- Market names are placeholders until the real Midwest market list is imported.
insert into public.markets (brand_id, name, country, timezone) values
  ('midwest', 'Sample Market North', 'US', 'America/Chicago'),
  ('midwest', 'Sample Market South', 'US', 'America/Chicago')
on conflict (brand_id, name) do nothing;
