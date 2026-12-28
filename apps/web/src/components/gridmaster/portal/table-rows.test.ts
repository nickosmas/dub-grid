import { describe, expect, it } from "vitest";
import { filterRows, groupRows, sortRows, type TableFilter } from "./table-rows";

const rows = [
  { name: "Calm Haven", status: "active", last: 3 },
  { name: "alder House", status: "suspended", last: null },
  { name: "Birch Grove", status: "active", last: 9 },
];
const status: TableFilter<(typeof rows)[number]> = {
  id: "status",
  label: "Status",
  options: [],
  read: (row) => [row.status],
};
const names = (list: typeof rows) => list.map((row) => row.name);

describe("table rows", () => {
  it("finds every typed word, in any order", () => {
    const searchOf = (row: (typeof rows)[number]) => [row.name, null];
    expect(names(filterRows(rows, { term: " haven calm ", searchOf }))).toEqual(["Calm Haven"]);
    expect(filterRows(rows, { term: "calm grove", searchOf })).toEqual([]);
  });

  it("takes any ticked choice, and leaves an empty filter off", () => {
    const filters = [status];
    expect(names(filterRows(rows, { filters, chosen: { status: ["suspended"] } }))).toEqual([
      "alder House",
    ]);
    expect(filterRows(rows, { filters, chosen: { status: ["active", "suspended"] } })).toHaveLength(
      3,
    );
    expect(filterRows(rows, { filters, chosen: { status: [] } })).toHaveLength(3);
  });

  it("sorts without regard to case, and keeps rows with nothing last both ways", () => {
    expect(names(sortRows(rows, (row) => row.name, "asc"))).toEqual([
      "alder House",
      "Birch Grove",
      "Calm Haven",
    ]);
    expect(names(sortRows(rows, (row) => row.last, "asc")).at(-1)).toBe("alder House");
    expect(names(sortRows(rows, (row) => row.last, "desc"))).toEqual([
      "Birch Grove",
      "Calm Haven",
      "alder House",
    ]);
  });

  it("puts rows under headings by name, and those without one last", () => {
    const groups = groupRows(
      rows,
      (row) => (row.last === null ? null : { key: row.name, label: row.name }),
      "None",
    );
    expect(groups.map(({ label, rows: held }) => [label, held.length])).toEqual([
      ["Birch Grove", 1],
      ["Calm Haven", 1],
      ["None", 1],
    ]);
    expect(groupRows([], () => null, "None")).toEqual([]);
  });
});
