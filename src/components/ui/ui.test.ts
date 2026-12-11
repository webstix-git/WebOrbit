import { describe, expect, it } from "vitest";
import { filterOptions, listPlacement } from "./combobox";
import { applyTable, paginate, type Column, type FilterDef } from "./data-table";
import { TOAST_MS } from "./toast";

describe("Combobox listPlacement", () => {
  it("opens below when there is room", () =>
    expect(listPlacement({ top: 100, bottom: 136 }, 900)).toEqual({ up: false, max: 256 }));
  it("opens upward near the bottom of the window", () =>
    expect(listPlacement({ top: 820, bottom: 856 }, 900)).toEqual({ up: true, max: 256 }));
  it("caps the height to the space on its side", () =>
    expect(listPlacement({ top: 212, bottom: 248 }, 460)).toEqual({ up: false, max: 200 }));
  it("never goes below 160px", () => expect(listPlacement({ top: 40, bottom: 76 }, 200).max).toBe(160));
});

describe("Combobox filterOptions", () => {
  const opts = [
    { value: "1", label: "Northwind Dental", hint: "Madison, WI" },
    { value: "2", label: "Lakeshore Realty", hint: "La Crosse" },
    { value: "3", label: "Harbor & Pine Law" },
  ];
  it("returns everything for an empty query", () => expect(filterOptions(opts, "  ")).toHaveLength(3));
  it("matches label and hint, case-insensitive", () => {
    expect(filterOptions(opts, "dental").map((o) => o.value)).toEqual(["1"]);
    expect(filterOptions(opts, "crosse").map((o) => o.value)).toEqual(["2"]);
  });
  it("needs every word to match", () => {
    expect(filterOptions(opts, "north madison").map((o) => o.value)).toEqual(["1"]);
    expect(filterOptions(opts, "north crosse")).toEqual([]);
  });
});

interface Row {
  id: string;
  name: string;
  price: number | null;
  status: string;
}
const rows: Row[] = [
  { id: "a", name: "beta", price: 10, status: "active" },
  { id: "b", name: "Alpha", price: null, status: "paused" },
  { id: "c", name: "gamma 2", price: 5, status: "active" },
  { id: "d", name: "gamma 10", price: 30, status: "active" },
];
const columns: Column<Row>[] = [
  { key: "name", header: "Name", sortValue: (r) => r.name, render: (r) => r.name },
  { key: "price", header: "Price", sortValue: (r) => r.price, render: (r) => String(r.price) },
];
const filters: FilterDef<Row>[] = [{ key: "status", label: "Status", options: [], match: (r, v) => r.status === v }];

describe("DataTable applyTable", () => {
  it("searches all words", () => {
    expect(applyTable(rows, { query: "gamma 1", searchText: (r) => r.name }).map((r) => r.id)).toEqual(["d"]);
  });
  it("applies filters from values, ignoring empty ones", () => {
    expect(applyTable(rows, { filters, values: { status: "active" } })).toHaveLength(3);
    expect(applyTable(rows, { filters, values: { status: "" } })).toHaveLength(4);
  });
  it("ignores hidden filters", () => {
    expect(applyTable(rows, { filters: [{ ...filters[0], hidden: true }], values: { status: "paused" } })).toHaveLength(
      4,
    );
  });
  it("sorts text naturally and case-insensitively", () => {
    const ids = applyTable(rows, { columns, sort: { key: "name", dir: "asc" } }).map((r) => r.id);
    expect(ids).toEqual(["b", "a", "c", "d"]); // Alpha, beta, gamma 2, gamma 10
  });
  it("sorts numbers and puts empty values last in both directions", () => {
    expect(applyTable(rows, { columns, sort: { key: "price", dir: "asc" } }).map((r) => r.id)).toEqual([
      "c",
      "a",
      "d",
      "b",
    ]);
    expect(applyTable(rows, { columns, sort: { key: "price", dir: "desc" } }).map((r) => r.id)).toEqual([
      "d",
      "a",
      "c",
      "b",
    ]);
  });
  it("does not change the input", () => {
    applyTable(rows, { columns, sort: { key: "name", dir: "desc" } });
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("DataTable paginate", () => {
  const list = Array.from({ length: 60 }, (_, i) => i);
  it("slices pages and clamps out-of-range pages", () => {
    expect(paginate(list, 1, 25)).toMatchObject({ pages: 3, page: 1 });
    expect(paginate(list, 3, 25).rows).toHaveLength(10);
    expect(paginate(list, 9, 25).page).toBe(3);
    expect(paginate([], 1, 25)).toMatchObject({ pages: 1, page: 1, rows: [] });
  });
});

describe("Toast", () => {
  it("auto-hides after 6 seconds (UI standard 8)", () => expect(TOAST_MS).toBe(6000));
});
