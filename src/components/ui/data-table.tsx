import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "./card";
import { Input } from "./field";
import { Button } from "./button";
import { Combobox, type ComboOption } from "./combobox";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  className?: string;
  /** Hide the column (e.g. "Company" for people who see one brand). */
  hidden?: boolean;
}

/**
 * A filter shown above the table and kept in the URL (?key=value).
 * With options: a searchable dropdown. Without: an on/off button (value "1").
 */
export interface FilterDef<T> {
  key: string;
  label: string;
  options?: readonly ComboOption[];
  match: (row: T, value: string) => boolean;
  hidden?: boolean;
}

export type SortState = { key: string; dir: "asc" | "desc" } | null;

/** Search, filter and sort (pure; unit-tested). */
export function applyTable<T>(
  rows: readonly T[],
  opts: {
    query?: string;
    searchText?: (row: T) => string;
    filters?: readonly FilterDef<T>[];
    values?: Record<string, string>;
    columns?: readonly Column<T>[];
    sort?: SortState;
  },
): T[] {
  const words = (opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  let out = rows.filter((r) => {
    if (words.length && opts.searchText) {
      const text = opts.searchText(r).toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
    }
    for (const f of opts.filters ?? []) {
      const v = opts.values?.[f.key];
      if (v && !f.hidden && !f.match(r, v)) return false;
    }
    return true;
  });
  const col = opts.sort && opts.columns?.find((c) => c.key === opts.sort!.key);
  if (col?.sortValue) {
    const get = col.sortValue;
    const sign = opts.sort!.dir === "asc" ? 1 : -1;
    out = out.toSorted((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x == null || x === "") return y == null || y === "" ? 0 : 1; // empties last
      if (y == null || y === "") return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * sign;
      return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" }) * sign;
    });
  }
  return out;
}

export function paginate<T>(rows: readonly T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { pages, page: current, rows: rows.slice((current - 1) * size, current * size) };
}

const PAGE_SIZES = [25, 50, 100] as const;

/**
 * The standard list (UI standard 2): search, filters, sortable headers, paging,
 * loading / error / empty states. Search, filters and sort live in the URL.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  rowHref,
  onRowClick,
  onRowHover,
  searchText,
  searchPlaceholder = "Search",
  filters = [],
  defaultSort = null,
  loading,
  error,
  emptyText = "Nothing here yet.",
  toolbar,
  stackOnPhone,
  footer,
}: {
  rows: readonly T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  /** Clicking a row opens this link. */
  rowHref?: (row: T) => string;
  /** Clicking a row runs this (e.g. opens a side panel for a child item). */
  onRowClick?: (row: T) => void;
  /** Pointer over a row (e.g. start loading the record it opens). */
  onRowHover?: (row: T) => void;
  /** Text the search box matches against. Omit to hide the search box. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: readonly FilterDef<T>[];
  defaultSort?: SortState;
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
  /** Extra controls at the right of the filter bar. */
  toolbar?: React.ReactNode;
  /** Below 640px each row becomes a small card (cells stacked) instead of a table that scrolls sideways. */
  stackOnPhone?: boolean;
  /** Shown under the table, e.g. totals. Receives the filtered rows. */
  footer?: (filtered: T[]) => React.ReactNode;
}) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [pageSize, setPageSize] = React.useState<number>(PAGE_SIZES[0]);
  const query = params.get("q") ?? "";
  const values = Object.fromEntries(filters.map((f) => [f.key, params.get(f.key) ?? ""]));
  const sortParam = params.get("sort");
  const sort: SortState = sortParam
    ? { key: sortParam.replace(/^-/, ""), dir: sortParam.startsWith("-") ? "desc" : "asc" }
    : defaultSort;
  const page = Number(params.get("page") ?? "1") || 1;

  const setParam = (key: string, value: string, keepPage = false) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        if (!keepPage) p.delete("page");
        return p;
      },
      { replace: true },
    );

  const visibleColumns = columns.filter((c) => !c.hidden);
  const filtered = applyTable(rows, { query, searchText, filters, values, columns, sort });
  const paged = paginate(filtered, page, pageSize);
  const activeFilters = filters.some((f) => values[f.key]) || query;

  function toggleSort(c: Column<T>) {
    if (!c.sortValue) return;
    const next = sort?.key === c.key && sort.dir === "asc" ? `-${c.key}` : c.key;
    setParam("sort", next);
  }

  // A list with nothing to search or filter shows no tools bar; a short, unfiltered one shows no count.
  const hasTools = !!searchText || filters.some((f) => !f.hidden) || !!toolbar;
  const showCount = !!footer || filtered.length !== rows.length || rows.length > PAGE_SIZES[0];

  return (
    <div>
      {hasTools && (
        <div className="ui-table-tools mb-4 flex flex-wrap items-center gap-2">
          {searchText && (
            <div className="relative min-w-60 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
              <Input
                className="pl-9"
                type="search"
                aria-label="Search"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => setParam("q", e.target.value)}
              />
            </div>
          )}
          {filters
            .filter((f) => !f.hidden)
            .map((f) =>
              f.options ? (
                <Combobox
                  key={f.key}
                  className="w-48"
                  aria-label={f.label}
                  placeholder={f.label}
                  options={f.options}
                  value={values[f.key]}
                  onChange={(v) => setParam(f.key, v)}
                />
              ) : (
                <Button
                  key={f.key}
                  variant={values[f.key] ? "dark" : "outline"}
                  aria-pressed={!!values[f.key]}
                  onClick={() => setParam(f.key, values[f.key] ? "" : "1")}
                >
                  {f.label}
                </Button>
              ),
            )}
          {activeFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setParams(
                  (p) => {
                    ["q", "page", ...filters.map((f) => f.key)].forEach((k) => p.delete(k));
                    return p;
                  },
                  { replace: true },
                )
              }
            >
              Clear filters
            </Button>
          )}
          {toolbar && <div className="ml-auto flex items-center gap-2">{toolbar}</div>}
        </div>
      )}
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-200">
          {error}
        </p>
      )}
      <Card className="overflow-x-auto">
        <table className={cn("w-full text-sm", stackOnPhone && "ui-table-stack")}>
          <thead className="ui-thead bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              {visibleColumns.map((c) => {
                const sorted = sort?.key === c.key ? sort.dir : null;
                return (
                  <th
                    key={c.key}
                    aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}
                    className={cn("px-4 py-2.5 font-medium", c.align === "right" && "text-right", c.className)}
                  >
                    {c.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c)}
                        className={cn(
                          "inline-flex items-center gap-1 hover:text-ink-800",
                          sorted && "text-ink-800",
                          c.align === "right" && "flex-row-reverse",
                        )}
                      >
                        {c.header}
                        {sorted === "asc" && <ArrowUp className="size-3" />}
                        {sorted === "desc" && <ArrowDown className="size-3" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length} className="px-4 py-12 text-center">
                  <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" />
                </td>
              </tr>
            ) : paged.rows.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length} className="px-4 py-10 text-center text-ink-500">
                  {rows.length === 0 ? emptyText : "Nothing matches these filters."}
                </td>
              </tr>
            ) : (
              paged.rows.map((r) => {
                const href = rowHref?.(r);
                const clickable = !!href || !!onRowClick;
                return (
                  <tr
                    key={rowKey(r)}
                    onMouseEnter={onRowHover ? () => onRowHover(r) : undefined}
                    onClick={
                      clickable
                        ? (e) => {
                            if ((e.target as HTMLElement).closest("a,button,input,label")) return;
                            if (href) navigate(href);
                            else onRowClick?.(r);
                          }
                        : undefined
                    }
                    className={cn("ui-tr hover:bg-ink-50/60", clickable && "cursor-pointer")}
                  >
                    {visibleColumns.map((c) => (
                      <td
                        key={c.key}
                        className={cn(
                          "ui-td px-4 py-2.5 text-ink-700",
                          c.align === "right" && "text-right tabular-nums",
                          c.className,
                        )}
                      >
                        {c.render(r)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </Card>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-500">
        <div>{showCount && (footer ? footer(filtered) : `${filtered.length} of ${rows.length}`)}</div>
        {filtered.length > PAGE_SIZES[0] && (
          <div className="flex items-center gap-2">
            <span>Rows</span>
            <Combobox
              className="w-20"
              aria-label="Rows per page"
              clearable={false}
              options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
              value={String(pageSize)}
              onChange={(v) => {
                setPageSize(Number(v) || PAGE_SIZES[0]);
                setParam("page", "", false);
              }}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={paged.page <= 1}
              onClick={() => setParam("page", String(paged.page - 1), true)}
            >
              <ChevronLeft />
            </Button>
            <span className="tabular-nums">
              {paged.page} / {paged.pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={paged.page >= paged.pages}
              onClick={() => setParam("page", String(paged.page + 1), true)}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
