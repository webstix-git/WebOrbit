import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import type { ModuleManifest, SearchResult } from "@/platform/modules/define";
import { cn } from "@/lib/utils";

/**
 * Top-bar search for the open app (its manifest's `search`). Type 2+ letters; arrows and Enter pick a result,
 * Esc closes. One search box per screen: app lists do not add their own.
 */
const shortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

export function GlobalSearch({ app }: { app: ModuleManifest }) {
  const search = app.search!;
  const navigate = useNavigate();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ term: string; hits: SearchResult[]; error: boolean } | null>(null);
  const [at, setAt] = useState(0);
  const term = q.trim();
  const ready = result?.term === term;
  const hits = term.length >= 2 && ready ? result.hits : [];
  const error = ready && result.error;
  const busy = term.length >= 2 && !ready;

  useEffect(() => {
    if (term.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      search
        .run(term)
        .then((h) => {
          if (!live) return;
          setResult({ term, hits: h, error: false });
          setAt(0);
        })
        .catch(() => {
          if (live) setResult({ term, hits: [], error: true });
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [term, search]);

  // Ctrl+K / Cmd+K jumps to the search from anywhere in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  function go(r: SearchResult) {
    setOpen(false);
    setQ("");
    navigate(r.to);
  }

  const show = open && term.length >= 2;
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-label={search.placeholder}
        placeholder={search.placeholder}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAt((i) => Math.min(hits.length - 1, i + 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => Math.max(0, i - 1));
          }
          if (e.key === "Enter" && hits[at]) go(hits[at]);
        }}
        className="ui-search h-9 w-full rounded-full border border-ink-200 bg-white/80 pr-3 pl-9 lg:pr-14 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
      />
      {!q && (
        <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-md border border-ink-200 bg-white px-1.5 py-0.5 font-sans text-[11px] text-ink-500 lg:block">
          {shortcut}
        </kbd>
      )}
      {show && (
        <div
          id={listId}
          role="listbox"
          className="absolute top-full right-0 left-0 z-40 mt-1.5 max-h-96 overflow-auto rounded-xl border border-ink-200 bg-white py-1.5 shadow-lg"
        >
          {busy && !hits.length && <p className="px-4 py-2 text-sm text-ink-500">Searching…</p>}
          {!busy && !hits.length && (
            <p className="px-4 py-2 text-sm text-ink-500">
              {error ? "Search is not available right now. Try again." : `Nothing found for “${term}”.`}
            </p>
          )}
          {hits.map((r, i) => {
            const heading = i === 0 || hits[i - 1].group !== r.group ? r.group : null;
            return (
              <div key={`${r.group}:${r.id}`}>
                {heading && <p className="px-4 pt-2 pb-1 text-xs font-semibold text-ink-500">{heading}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === at}
                  onPointerEnter={() => setAt(i)}
                  onClick={() => go(r)}
                  className={cn("flex w-full flex-col px-4 py-2 text-left", i === at && "bg-brand-50")}
                >
                  <span className="text-sm font-medium text-ink-900">{r.label}</span>
                  {r.hint && <span className="text-xs text-ink-500">{r.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
