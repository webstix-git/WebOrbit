import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Minimal data hook for Supabase calls. `load` must throw on error
 * (use `unwrap()` below). Re-runs when `deps` change; `reload()` re-fetches.
 */
export function useQuery<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });

  const run = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const value = await loadRef.current();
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
  // oxlint-disable-next-line react/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => void run(), deps);
  return { data, error, loading, reload: run };
}

/** Turn a Supabase `{ data, error }` result into a value or a thrown Error. */
export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
