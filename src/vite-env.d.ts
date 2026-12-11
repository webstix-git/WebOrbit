/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BRAND?: "webstix" | "midwest";
  readonly VITE_SITE_URL_WEBSTIX?: string;
  readonly VITE_SITE_URL_MIDWEST?: string;
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
