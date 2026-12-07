import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Screen data kept in memory for this browser tab: a screen you come back to shows what it showed last time at
 * once and refreshes in the background (stale-while-revalidate). Keys must include the signed-in user's id;
 * the cache is also emptied on sign-out (clearQueryCache).
 */
const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

export function clearQueryCache() {
  cache.clear();
  inflight.clear();
}

/** One load per key at a time (a prefetch and the screen share it). */
function loadOnce<T>(key: string | undefined, load: () => Promise<T>): Promise<T> {
  if (!key) return load();
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = load()
    .then((v) => {
      cache.set(key, v);
      return v;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Start loading a screen's data before it opens (e.g. on hover of a link). No-op when it is already there. */
export function prefetch<T>(key: string, load: () => Promise<T>) {
  if (cache.has(key) || inflight.has(key)) return;
  loadOnce(key, load).catch(() => undefined);
}

/**
 * Minimal data hook for Supabase calls. `load` must throw on error
 * (use `unwrap()` below). Re-runs when `deps` change; `reload()` re-fetches.
 * With `key`, the last result shows at once (loading stays false) while it refreshes.
 */
export function useQuery<T>(load: () => Promise<T>, deps: unknown[], opts?: { key?: string }) {
  const key = opts?.key;
  const [data, setData] = useState<T | undefined>(() => (key ? (cache.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !(key && cache.has(key)));
  const seq = useRef(0);
  const loadRef = useRef(load);
  const keyRef = useRef(key);
  useLayoutEffect(() => {
    loadRef.current = load;
    keyRef.current = key;
  });

  const run = useCallback(async (force = false) => {
    const id = ++seq.current;
    const k = keyRef.current;
    const cached = k !== undefined && cache.has(k);
    if (cached) setData(cache.get(k) as T);
    setLoading(!cached);
    try {
      if (force && k) inflight.delete(k);
      const value = await loadOnce(k, () => loadRef.current());
      if (id === seq.current) {
        setData(value);
        setError(null);
      }
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  // Fetching is the external system this effect syncs with; deps are the caller's.
  // oxlint-disable-next-line react/set-state-in-effect, react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
  useEffect(() => void run(), [...deps, key]);
  const reload = useCallback(() => run(true), [run]);
  return { data, error, loading, reload };
}

/** Turn a Supabase `{ data, error }` result into a value or a thrown Error. */
export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
