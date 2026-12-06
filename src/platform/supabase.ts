import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** True when the build has Supabase settings (see .env.example). */
export const supabaseConfigured = Boolean(url && key);

/**
 * The only Supabase client in the app. Uses the public anon key; every query is
 * filtered by Row Level Security in the database. Never use a service key here.
 */
export const supabase = createClient(url || "http://localhost:54321", key || "missing-anon-key", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
