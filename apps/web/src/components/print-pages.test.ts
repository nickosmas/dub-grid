import { describe, expect, it } from "vitest";

import { paginatePrint, type PrintPageItem } from "./print-pages";

const rows = (count: number, height = 10) => Array.from({ length: count }, () => height);

function rowsOf(pages: PrintPageItem[][], section: number): number[] {
  return pages
    .flat()
    .flatMap((item) =>
      item.kind === "section" && item.section === section
        ? Array.from({ length: item.to - item.from }, (_, index) => item.from + index)
        : [],
    );
}

describe("paginatePrint", () => {
  it("keeps everything on one page when it fits", () => {
    const pages = paginatePrint({
      height: 100,
      sections: [{ lead: 10, rows: rows(3), foot: 5 }],
      keys: [20, 10],
    });
    expect(pages).toEqual([
      [
        { kind: "section", section: 0, from: 0, to: 3, foot: true, continued: false },
        { kind: "key", key: 0 },
        { kind: "key", key: 1 },
      ],
    ]);
  });

  it("moves an area that fits a page whole rather than splitting it", () => {
    const area = { lead: 10, rows: rows(5), foot: 5 };
    const pages = paginatePrint({ height: 100, sections: [area, area], keys: [] });
    expect(pages).toHaveLength(2);
    expect(pages[1]).toEqual([
      { kind: "section", section: 1, from: 0, to: 5, foot: true, continued: false },
    ]);
  });

  it("continues a long area, printing every row once and its totals once with the last rows", () => {
    const pages = paginatePrint({
      height: 100,
      sections: [{ lead: 20, rows: rows(20), foot: 15 }],
      keys: [],
    });
    expect(rowsOf(pages, 0)).toEqual(Array.from({ length: 20 }, (_, index) => index));
    const items = pages.flat() as Extract<PrintPageItem, { kind: "section" }>[];
    expect(items.map((item) => item.continued)).toEqual([false, true, true]);
    expect(items.map((item) => item.foot)).toEqual([false, false, true]);
  });

  it("never leaves totals, or one person, alone on a page", () => {
    // Eight rows fill the page exactly, leaving no room for the totals.
    const pages = paginatePrint({
      height: 100,
      sections: [{ lead: 20, rows: rows(8), foot: 15 }],
      keys: [],
    });
    expect(pages).toHaveLength(2);
    expect(pages[1]).toEqual([
      { kind: "section", section: 0, from: 6, to: 8, foot: true, continued: true },
    ]);
  });

  it("starts a long area on the next page when under two rows would fit", () => {
    const pages = paginatePrint({
      height: 100,
      sections: [
        { lead: 10, rows: rows(5), foot: 5 },
        { lead: 20, rows: rows(20), foot: 5 },
      ],
      keys: [],
    });
    expect(pages[0]).toHaveLength(1);
    expect(pages[1][0]).toMatchObject({ section: 1, from: 0, continued: false });
  });

  it("keeps the key together on a page of its own when it doesn't fit under the last area", () => {
    const pages = paginatePrint({
      height: 100,
      sections: [{ lead: 10, rows: rows(5), foot: 5 }],
      keys: [20, 20, 20],
    });
    expect(pages).toHaveLength(2);
    expect(pages[1].map((item) => item.kind)).toEqual(["key", "key", "key"]);
  });

  it("starts each period on its own page", () => {
    const area = { lead: 10, rows: rows(1), foot: 0 };
    const pages = paginatePrint({
      height: 100,
      sections: [
        { ...area, startsPage: true },
        { ...area, startsPage: true },
      ],
      keys: [],
    });
    expect(pages).toHaveLength(2);
  });

  it("gives a row taller than a page one of its own, and never an empty page", () => {
    const pages = paginatePrint({
      height: 100,
      sections: [{ lead: 10, rows: [10, 200, 10], foot: 5 }],
      keys: [95, 300],
    });
    expect(rowsOf(pages, 0)).toEqual([0, 1, 2]);
    expect(pages.every((page) => page.length > 0)).toBe(true);
  });
});
