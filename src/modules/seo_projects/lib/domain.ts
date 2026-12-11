/** "https://www.Example.com/page" -> "example.com" (same rule as app.seo_clean_domain in the database). */
export function bareDomain(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#:].*$/, "");
}

/** The domain an estimate starts with: the client's first domain, else their website, else empty. */
export function clientDomain(domains: string[], website: string | null | undefined): string {
  return domains[0] ?? bareDomain(website);
}
