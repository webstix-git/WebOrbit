import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import type { SearchResult } from "@/platform/modules/define";
import { STATUS_LABEL, type EstimateStatus } from "./api";
import { FOLLOW_UP_DAYS } from "./lib/flow";

/**
 * Top-bar search in SEO Projects: estimates by number or name, and clients by name (RLS limits both to what the
 * person may see). A client opens the estimates list filtered to that client.
 */
export async function searchSeo(query: string): Promise<SearchResult[]> {
  // PostgREST filter syntax: keep only characters that cannot break the or() expression.
  const q = query.replace(/[^\p{L}\p{N} .'&-]/gu, " ").trim();
  if (q.length < 2) return [];
  const like = `%${q}%`;
  const [estimates, clients] = await Promise.all([
    supabase
      .from("seo_estimates")
      .select("id, code, name, status")
      .or(`code.ilike.${like},name.ilike.${like}`)
      .order("created_at", { ascending: false })
      .limit(6)
      .then(unwrap) as Promise<{ id: string; code: string; name: string; status: EstimateStatus }[]>,
    supabase
      .from("organizations")
      .select("id, name, status")
      .ilike("name", like)
      .is("deleted_at", null)
      .order("name")
      .limit(5)
      .then(unwrap) as Promise<{ id: string; name: string; status: string }[]>,
  ]);
  return [
    ...clients.map((c) => ({
      id: c.id,
      label: c.name,
      hint: c.status === "prospect" ? "Prospect · see their estimates" : "See their estimates",
      group: "Clients",
      to: `/admin/seo_projects?client=${c.id}`,
    })),
    ...estimates.map((e) => ({
      id: e.id,
      label: e.name,
      hint: `${e.code} · ${STATUS_LABEL[e.status]}`,
      group: "Estimates",
      to: `/admin/seo_projects/${e.id}`,
    })),
  ];
}

/** Menu counts: sent estimates with no answer for FOLLOW_UP_DAYS or more (RLS limits them to what the person sees). */
export async function seoNavCounts(): Promise<Record<string, number>> {
  const cutoff = new Date(Date.now() - FOLLOW_UP_DAYS * 86_400_000).toISOString();
  const { count, error } = await supabase
    .from("seo_estimates")
    .select("id", { count: "exact", head: true })
    .eq("status", "sent")
    .lte("updated_at", cutoff);
  if (error) return {};
  return { "": count ?? 0 };
}

/** The SEO card on All apps: estimates to follow up, and my drafts to finish. */
export async function seoLauncherInfo(): Promise<{ badge?: string; note?: string }> {
  const [counts, drafts] = await Promise.all([
    seoNavCounts(),
    supabase.from("seo_estimates").select("id", { count: "exact", head: true }).eq("status", "draft"),
  ]);
  const due = counts[""] ?? 0;
  const d = drafts.count ?? 0;
  return {
    badge: due ? `${due} to follow up` : undefined,
    note: d ? `${d} ${d === 1 ? "draft" : "drafts"} to finish` : undefined,
  };
}
