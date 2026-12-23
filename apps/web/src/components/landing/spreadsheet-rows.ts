/**
 * The hero's schedule as it was printed and then marked up by hand. Once
 * every mark is read, it is the schedule in hero-schedule.json, which the
 * picture beside it is taken from. Only the counts are wrong, as they are when
 * nobody recounts.
 */
export type SheetRowData = {
  name: string;
  cert: string;
  tone: "blue" | "lavender" | "plain";
  days: string;
  marks: Record<number, CellMark>;
};

export type Note = {
  text: string;
  pen: "red" | "blue" | "pencil";
  /** Where the note's middle sits across the cell, 0 to 76. */
  x?: number;
  size?: number;
};

export type CellMark = {
  /** What was printed there: rubbed out, or scribbled over for a call-off. */
  was?: string;
  /** Painted over instead, so what was there no longer shows. */
  isWhitedOut?: boolean;
  note?: Note;
  circle?: "cell" | "two-rows" | "top-line";
  /** A swap trades this cell's shift with the one below it. */
  arrow?: "swap" | "next-row" | "two-rows-down";
  isTypedAtStart?: boolean;
};

export const CALLED_OFF = "C/O";

// Cells are `text` or `text~fill`; fills are the marks people make by hand, and
// parentheses are work in the other area.
export const ROWS: SheetRowData[] = [
  {
    name: "M. SULLIVAN DCSN",
    cert: "JLCSN",
    tone: "blue",
    days: "X|Ofc|Ofc|Ofc|Ofc|H~holiday|X|X|Ofc|Ofc|Ofc|Ofc|H~holiday|X",
    marks: {
      3: { note: { text: "½ day", pen: "pencil", x: 57, size: 16 } },
      9: { note: { text: "in at 10", pen: "pencil", x: 52, size: 15 } },
    },
  },
  {
    name: "Thomas Crawford Mentor",
    cert: "JLCSN",
    tone: "lavender",
    days: "Ds|Ofc|Ofc 8-3/E 3-11|X|X|Ds|Ofc|7-3/VN|Ofc|X|X|Ds|Ds|Ofc",
    marks: {
      0: { note: { text: "late 9:30", pen: "pencil", x: 47, size: 16 } },
      2: { note: { text: "+ on call?", pen: "red" } },
      7: { note: { text: "leave by 1!", pen: "red", size: 17 } },
    },
  },
  {
    name: "Carol H. Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "X|X|V~vacation|V~vacation|V~vacation|V~vacation|V~vacation|E|E|Ds|Ds|Es|X|X",
    marks: {
      3: { note: { text: "approved ??", pen: "red", x: 76, size: 22 } },
      8: {
        was: "D",
        isWhitedOut: true,
        arrow: "swap",
        note: { text: "swap", pen: "red", x: 20, size: 17 },
      },
    },
  },
  {
    name: "Diane P. Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "E|E|Ds|(E)|X|X|Es~changed|D|D|X|X|(D)|D|7-3/3-11",
    marks: {
      2: {
        was: "E",
        isWhitedOut: true,
        arrow: "swap",
        note: { text: "swap", pen: "red", x: 20, size: 17 },
      },
      3: { circle: "two-rows", note: { text: "both?", pen: "red", x: 80 } },
      6: { was: "E", isWhitedOut: true },
      8: { was: "E" },
      13: { note: { text: "again??", pen: "red" } },
    },
  },
  {
    name: "Laura M. Mentor/Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "Es|C/O~changed|E~changed|(E)|E 3-11~changed|Es|E|X|X|(E)|E|Es|E|Es",
    marks: {
      1: {
        was: "E",
        arrow: "two-rows-down",
      },
      2: { was: "Ds" },
      4: { note: { text: "til 9??", pen: "blue" } },
      9: { was: "E" },
    },
  },
  {
    name: "Susan F. Supv/Nurse",
    cert: "JLCSN",
    tone: "lavender",
    days: "D|X|X|VN~visit|VN~visit|D|Ds|Ds|X|X|VN~visit|VN~visit|D|D",
    marks: {
      0: { was: "N", isWhitedOut: true },
      1: { note: { text: "DON'T CALL on days off", pen: "red", x: 76, size: 18 } },
    },
  },
  {
    name: "Kevin D.",
    cert: "Staff",
    tone: "plain",
    days: "X|E|D|E|E|C/O|X|E|7-3/3-11~changed|E|E|X|X|E",
    marks: {
      1: { was: "X" },
      4: { note: { text: "til 9 only", pen: "blue", x: 46, size: 17 }, isTypedAtStart: true },
      5: { was: "E" },
      8: { note: { text: "OT !!", pen: "red", size: 21 } },
      11: { note: { text: "maybe", pen: "pencil", x: 52, size: 17 } },
    },
  },
  {
    name: "Nate C.",
    cert: "Staff",
    tone: "plain",
    days: "D|D|E|C/O~changed|X|D/E 3-11~changed|D|D|E|E|C/O~changed|X|E|D",
    marks: {
      2: { was: "D" },
      3: {
        was: "D",
        arrow: "next-row",
        note: { text: "6am", pen: "red", x: 50, size: 15 },
      },
      5: {
        circle: "top-line",
        note: { text: "double, ok?", pen: "blue", size: 18 },
      },
      10: { was: "D" },
    },
  },
  {
    name: "Janet M.",
    cert: "Staff",
    tone: "plain",
    days: "(E)|D|D|D|X|C/O|E~changed|X|(D)|D|D|E|(E) 3-11~pink|X",
    marks: {
      0: { circle: "cell", note: { text: "which unit?", pen: "red", size: 16 } },
      3: { was: "X" },
      5: { was: "E" },
      6: { was: "X" },
      10: { was: "X" },
      12: { note: { text: "per Carol", pen: "blue", size: 18 } },
    },
  },
];

/** Day and evening staff each day as typed, with the pen's second try. */
export const COUNTS: { typed: string; fixed?: string }[] = [
  { typed: "3 / 2" },
  { typed: "3 / 2", fixed: "2/2?" },
  { typed: "3 / 3" },
  { typed: "2 / 1", fixed: "1/1!" },
  { typed: "1 / 2" },
  { typed: "3 / 4" },
  { typed: "#REF!" },
  { typed: "4 / 2" },
  { typed: "2 / 2", fixed: "2/3" },
  { typed: "2 / 3" },
  { typed: "3 / 2" },
  { typed: "1 / 3" },
  { typed: "4 / 2" },
  { typed: "2.5 / 3" },
];
/** Christmas, the one day DubGrid also shows as short. */
export const SHORT_DAYS = [5];
