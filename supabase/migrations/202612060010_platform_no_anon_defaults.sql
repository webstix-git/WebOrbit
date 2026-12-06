-- Anonymous visitors get no table access (golden rule 2). The platform core revoked this once,
-- but Supabase's default privileges grant anon access to every table created later, so module
-- tables were readable by anon (RLS still returned no rows). Revoke now and for all future objects.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema app from anon;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema app revoke execute on functions from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
