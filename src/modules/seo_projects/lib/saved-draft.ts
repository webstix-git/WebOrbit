/**
 * The unfinished new estimate, kept in this browser so a rep who is called away can pick it up again
 * (Estimates list: Resume / Discard). Only for new estimates; editing an existing one is not kept.
 * Holds the person's own choices only (no prices, no other people's data).
 */
const keyOf = (userId: string) => `seo:new-estimate:${userId}`;

export interface SavedDraft<T> {
  draft: T;
  step: number;
  /** Shown on the list ("Joe's Plumbing"). */
  label: string;
  savedAt: string;
}

export function readSavedDraft<T>(userId: string): SavedDraft<T> | null {
  try {
    const raw = localStorage.getItem(keyOf(userId));
    return raw ? (JSON.parse(raw) as SavedDraft<T>) : null;
  } catch {
    return null;
  }
}

export function writeSavedDraft<T>(userId: string, value: SavedDraft<T>) {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(value));
  } catch {
    // storage full or blocked: the draft is simply not kept
  }
}

export function clearSavedDraft(userId: string) {
  try {
    localStorage.removeItem(keyOf(userId));
  } catch {
    // nothing to clear
  }
}

/** Compare (side by side) or List view of packages; remembered per browser. */
const VIEW_KEY = "seo:package-view";
export type PackageView = "compare" | "list";
export function readPackageView(): PackageView {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (v === "compare" || v === "list") return v;
  } catch {
    // fall through
  }
  return typeof window !== "undefined" && window.innerWidth >= 1024 ? "compare" : "list";
}
export function writePackageView(v: PackageView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // not kept
  }
}
