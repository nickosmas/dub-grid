import { describe, expect, it } from "vitest";
import {
  formatReportCellForDisplay,
  isSortableReportColumn,
  reportRowSortOrder,
  sortReportRows,
  type OperationsReportCell,
} from "./table";

function column(rows: OperationsReportCell[][], index = 0): OperationsReportCell[] {
  return rows.map((row) => row[index]);
}

describe("sortReportRows", () => {
  it("orders ISO dates by date across years", () => {
    const rows = [["2026-01-05"], ["2025-12-31"], ["2026-11-02"], ["2026-02-10"]];

    expect(column(sortReportRows(rows, 0, "asc"))).toEqual([
      "2025-12-31",
      "2026-01-05",
      "2026-02-10",
      "2026-11-02",
    ]);
    expect(column(sortReportRows(rows, 0, "desc"))).toEqual([
      "2026-11-02",
      "2026-02-10",
      "2026-01-05",
      "2025-12-31",
    ]);
  });

  it("orders employee IDs by number, not as text", () => {
    const rows = [
      [{ text: "#1001", sortValue: 1001 }],
      [{ text: "#999", sortValue: 999 }],
      [{ text: "#20", sortValue: 20 }],
    ];

    expect(sortReportRows(rows, 0, "asc").map((row) => formatReportCellForDisplay(row[0]))).toEqual(
      ["#20", "#999", "#1001"],
    );
  });

  it("orders numbers numerically and booleans false before true", () => {
    expect(column(sortReportRows([[10], [9], [100], [0.5]], 0, "asc"))).toEqual([0.5, 9, 10, 100]);
    expect(column(sortReportRows([[true], [false], [true]], 0, "asc"))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("orders text without regard to case and with numbers inside it read as numbers", () => {
    const rows = [["bed 10"], ["Bed 9"], ["avery"], ["Blake"]];

    expect(column(sortReportRows(rows, 0, "asc"))).toEqual(["avery", "Bed 9", "bed 10", "Blake"]);
  });

  it("keeps empty cells last in both directions", () => {
    const rows: OperationsReportCell[][] = [
      ["-"],
      [3],
      [null],
      [1],
      [""],
      [undefined],
      [{ text: "Not resolved", sortValue: null }],
      [2],
    ];

    expect(column(sortReportRows(rows, 0, "asc")).slice(0, 3)).toEqual([1, 2, 3]);
    expect(column(sortReportRows(rows, 0, "desc")).slice(0, 3)).toEqual([3, 2, 1]);
    expect(reportRowSortOrder(rows, 0, "asc").slice(3)).toEqual([0, 2, 4, 5, 6]);
    expect(reportRowSortOrder(rows, 0, "desc").slice(3)).toEqual([0, 2, 4, 5, 6]);
  });

  it("keeps the report's own order for ties", () => {
    const rows = [
      ["Night", "Avery"],
      ["Day", "Blake"],
      ["Night", "Casey"],
      ["Day", "Drew"],
    ];

    expect(column(sortReportRows(rows, 0, "asc"), 1)).toEqual(["Blake", "Drew", "Avery", "Casey"]);
    expect(column(sortReportRows(rows, 0, "desc"), 1)).toEqual(["Avery", "Casey", "Blake", "Drew"]);
  });

  it("orders keyed cells by their sort value, not their text", () => {
    const rows = [
      [{ text: "May 2, 2026, 3:00 PM PDT", sortValue: "2026-05-02T22:00:00.000Z" }],
      [{ text: "May 10, 2026, 9:00 AM PDT", sortValue: "2026-05-10T16:00:00.000Z" }],
      [{ text: "Apr 30, 2026, 8:00 AM PDT", sortValue: "2026-04-30T15:00:00.000Z" }],
    ];

    expect(sortReportRows(rows, 0, "asc").map((row) => formatReportCellForDisplay(row[0]))).toEqual(
      ["Apr 30, 2026, 8:00 AM PDT", "May 2, 2026, 3:00 PM PDT", "May 10, 2026, 9:00 AM PDT"],
    );
  });

  it("puts numbers before text in a mixed column", () => {
    const rows = [["Not available"], [40], ["Coverage"], [5]];

    expect(column(sortReportRows(rows, 0, "asc"))).toEqual([5, 40, "Coverage", "Not available"]);
    expect(column(sortReportRows(rows, 0, "desc"))).toEqual(["Not available", "Coverage", 40, 5]);
  });

  it("returns a new array and leaves the report's rows as they were", () => {
    const rows = [[2], [1]];

    const sorted = sortReportRows(rows, 0, "asc");

    expect(sorted).not.toBe(rows);
    expect(rows).toEqual([[2], [1]]);
  });
});

describe("isSortableReportColumn", () => {
  const columns = [{ label: "Employee" }, { label: "Value", sortable: false as const }];

  it("accepts a column in range that allows sorting", () => {
    expect(isSortableReportColumn(columns, 0)).toBe(true);
  });

  it("refuses columns out of range or marked unsortable", () => {
    expect(isSortableReportColumn(columns, 1)).toBe(false);
    expect(isSortableReportColumn(columns, 2)).toBe(false);
    expect(isSortableReportColumn(columns, -1)).toBe(false);
    expect(isSortableReportColumn(columns, 0.5)).toBe(false);
  });
});

describe("formatReportCellForDisplay", () => {
  it("shows a keyed cell's text", () => {
    expect(formatReportCellForDisplay({ text: "#1001", sortValue: 1001 })).toBe("#1001");
  });

  it("shows an ISO date cell as a date", () => {
    expect(formatReportCellForDisplay("2026-05-03")).toBe("May 3, 2026");
  });
});
