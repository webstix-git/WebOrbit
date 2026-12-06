export interface SettingRow {
  module_id: string;
  key: string;
  scope_type: "default" | "brand" | "market";
  brand_id: string | null;
  market_id: string | null;
  value: unknown;
}

/** Same lookup order as app.setting(): market -> brand -> default -> manifest default. */
export function resolveSetting<T>(
  rows: SettingRow[],
  module: string,
  key: string,
  ctx: { brand?: string | null; market?: string | null },
  fallback: T,
): T {
  const mine = rows.filter((r) => r.module_id === module && r.key === key);
  const pick =
    (ctx.market && mine.find((r) => r.scope_type === "market" && r.market_id === ctx.market)) ||
    (ctx.brand && mine.find((r) => r.scope_type === "brand" && r.brand_id === ctx.brand)) ||
    mine.find((r) => r.scope_type === "default");
  return pick ? (pick.value as T) : fallback;
}
