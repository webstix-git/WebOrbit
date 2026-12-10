/** Product groups: products sharing a subcategory are alternative packages (pick one). Tested in products.test.ts. */
export interface Groupable {
  id: string;
  subcategory?: string | null;
}

export interface ProductGroup<T> {
  key: string;
  subcategory: string | null;
  items: T[];
}

const subKey = (s?: string | null) => s?.trim().toLowerCase() || "";

/** Products with the same non-empty subcategory form one group (case and spaces ignored); others stand alone. */
export function groupProducts<T extends Groupable>(products: T[]): ProductGroup<T>[] {
  const out: ProductGroup<T>[] = [];
  const byName = new Map<string, ProductGroup<T>>();
  for (const p of products) {
    const key = subKey(p.subcategory);
    if (!key) {
      out.push({ key: p.id, subcategory: null, items: [p] });
      continue;
    }
    let g = byName.get(key);
    if (!g) {
      g = { key: `sub:${key}`, subcategory: p.subcategory!.trim(), items: [] };
      byName.set(key, g);
      out.push(g);
    }
    g.items.push(p);
  }
  return out;
}

/** The other products in the same group (removed when this one is picked: one package per group). */
export function siblingIds<T extends Groupable>(products: T[], id: string): string[] {
  const key = subKey(products.find((x) => x.id === id)?.subcategory);
  if (!key) return [];
  return products.filter((x) => x.id !== id && subKey(x.subcategory) === key).map((x) => x.id);
}

export interface PickedItem {
  product_id: string;
  term_months: number;
  start_offset: number;
}

/**
 * Toggle a product in the selection. Picking a package replaces its group's other package and keeps that
 * package's term and start, so switching between Basic and Pro does not lose the investment settings.
 */
export function togglePick<T extends Groupable & { default_term_months: number; billing_type: string }>(
  products: T[],
  picked: PickedItem[],
  id: string,
): PickedItem[] {
  if (picked.some((p) => p.product_id === id)) return picked.filter((p) => p.product_id !== id);
  const product = products.find((p) => p.id === id);
  if (!product) return picked;
  const siblings = siblingIds(products, id);
  const replaced = picked.find((p) => siblings.includes(p.product_id));
  const item: PickedItem = {
    product_id: id,
    term_months: product.billing_type === "one_time" ? 1 : (replaced?.term_months ?? product.default_term_months),
    start_offset: replaced?.start_offset ?? 0,
  };
  return replaced ? picked.map((p) => (p.product_id === replaced.product_id ? item : p)) : [...picked, item];
}
