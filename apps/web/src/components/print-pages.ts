/** Papers the schedule prints on, always landscape: sizes are the sheet as it is read. */
export const PRINT_PAPERS = [
  { key: "letter", label: "Letter", hint: "8.5 x 11 in", widthIn: 11, heightIn: 8.5 },
  { key: "legal", label: "Legal", hint: "8.5 x 14 in", widthIn: 14, heightIn: 8.5 },
  { key: "tabloid", label: "Tabloid", hint: "11 x 17 in", widthIn: 17, heightIn: 11 },
] as const;

export type PrintPaperKey = (typeof PRINT_PAPERS)[number]["key"];
export type PrintPaper = (typeof PRINT_PAPERS)[number];

export const PRINT_MARGIN_IN = 0.5;
export const CSS_PX_PER_IN = 96;

export function printPaper(key: PrintPaperKey): PrintPaper {
  return PRINT_PAPERS.find((paper) => paper.key === key) ?? PRINT_PAPERS[0];
}

export function paperContentWidth(paper: PrintPaper): number {
  return (paper.widthIn - 2 * PRINT_MARGIN_IN) * CSS_PX_PER_IN;
}

export function paperContentHeight(paper: PrintPaper): number {
  return (paper.heightIn - 2 * PRINT_MARGIN_IN) * CSS_PX_PER_IN;
}

/** A section's measured heights, in CSS px. */
export interface PrintSectionSize {
  /** Its title and the row of dates, repeated on every page it continues on. */
  lead: number;
  rows: readonly number[];
  /** Its totals and the space after them, which stay with the last row. */
  foot: number;
  /** A new period starts a new page. */
  startsPage?: boolean;
}

export type PrintPageItem =
  | {
      kind: "section";
      section: number;
      /** Rows `from` up to, not including, `to`. */
      from: number;
      to: number;
      foot: boolean;
      continued: boolean;
    }
  | { kind: "key"; key: number };

/** Rows kept together where a section starts and ends, so no page holds one person of it. */
const MIN_ROWS_TOGETHER = 2;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Lays sections and then the key's blocks out on pages `height` tall. A
 * section that fits a page whole is never split; a longer one continues with
 * its title and dates repeated. Nothing is dropped: a row taller than a page
 * takes one of its own.
 */
export function paginatePrint({
  height,
  sections,
  keys,
}: {
  height: number;
  sections: readonly PrintSectionSize[];
  keys: readonly number[];
}): PrintPageItem[][] {
  const pages: PrintPageItem[][] = [[]];
  let left = height;
  const current = () => pages[pages.length - 1];
  const startPage = () => {
    if (current().length > 0) pages.push([]);
    left = height;
  };

  sections.forEach((size, section) => {
    const whole = size.lead + sum(size.rows) + size.foot;
    if (size.startsPage || (whole > left && whole <= height)) startPage();

    const count = size.rows.length;
    let from = 0;
    while (from < count) {
      let used = size.lead;
      let to = from;
      while (to < count) {
        const need = size.rows[to] + (to === count - 1 ? size.foot : 0);
        if (used + need > left) break;
        used += need;
        to += 1;
      }
      const together = Math.min(MIN_ROWS_TOGETHER, count - from);
      if (to - from < together && current().length > 0) {
        startPage();
        continue;
      }
      const over = MIN_ROWS_TOGETHER - (count - to);
      if (to < count && over > 0 && to - from > MIN_ROWS_TOGETHER) to -= over;
      if (to === from) to = from + 1;
      const foot = to === count;
      current().push({ kind: "section", section, from, to, foot, continued: from > 0 });
      left -= used;
      from = to;
      if (!foot) startPage();
    }
  });

  // The key reads as one thing, so it moves to a page of its own before it splits.
  const wholeKey = sum(keys);
  if (wholeKey > left && wholeKey <= height) startPage();
  keys.forEach((size, key) => {
    if (size > left) startPage();
    current().push({ kind: "key", key });
    left -= size;
  });

  return pages;
}
