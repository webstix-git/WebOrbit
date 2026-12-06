-- Supabase security advisor: pin search_path on the remaining app.* functions.
alter function app.touch() set search_path = '';
alter function app.register_module(text, text, text, text[], int, text) set search_path = '';
alter function app.enable_audit(regclass) set search_path = '';
