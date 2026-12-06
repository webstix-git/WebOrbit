import type { MarketRow, RoleRow } from "../api";
import type { BrandId, ProfileKind } from "@/platform/types";

/** Roles that fit a person: same brand, staff -> admin roles, client -> portal roles. */
export function rolesFor(roles: RoleRow[], brand: BrandId, kind: ProfileKind) {
  return roles.filter((r) => r.brand_id === brand && r.area === (kind === "staff" ? "admin" : "portal"));
}

export function CheckList<T extends { id: string; name: string }>({
  items,
  selected,
  onChange,
  disabled,
}: {
  items: T[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: (item: T) => boolean;
}) {
  if (!items.length) return <p className="text-sm text-ink-500">None available.</p>;
  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {items.map((it) => (
        <label
          key={it.id}
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-800 hover:bg-ink-50"
        >
          <input
            type="checkbox"
            className="size-4 accent-brand-600"
            checked={selected.includes(it.id)}
            disabled={disabled?.(it)}
            onChange={(e) => onChange(e.target.checked ? [...selected, it.id] : selected.filter((x) => x !== it.id))}
          />
          {it.name}
        </label>
      ))}
    </div>
  );
}

export const marketsFor = (markets: MarketRow[], brand: BrandId) =>
  markets.filter((m) => m.brand_id === brand && m.is_active);
