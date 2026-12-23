/**
 * The hero's schedule as someone typed it by hand: the same people and shifts
 * as hero-schedule.json, which the picture beside it is taken from.
 */
export type SheetRowData = {
  name: string;
  cert: string;
  tone: "blue" | "lavender" | "plain";
  days: string;
};

// Cells are `text` or `text~fill`; fills are the marks people make by hand, and
// parentheses are work in the other area.
export const ROWS: SheetRowData[] = [
  {
    name: "M. SULLIVAN DCSN",
    cert: "JLCSN",
    tone: "blue",
    days: "X|Ofc|Ofc|Ofc|Ofc|H~holiday|X|X|Ofc|Ofc|Ofc|Ofc|H~holiday|X",
  },
  {
    name: "Thomas Crawford Mentor",
    cert: "JLCSN",
    tone: "lavender",
    days: "Ds|Ofc|Ofc/3-11|X|X|Ds|Ofc|7-3/VN|Ofc|X|X|Ds|Ds|Ofc",
  },
  {
    name: "Carol H. Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "X|X|V~vacation|V~vacation|V~vacation|V~vacation|V~vacation|E|E|Ds|Ds|Es|X|X",
  },
  {
    name: "Diane P. Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "E|E|Ds|(E)|X|X|Es~changed|D|D|X|X|(D)|D|7-3/3-11",
  },
  {
    name: "Laura M. Mentor/Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "Es|X|E 3-11~changed|(E)|E|Es|E|X|X|(E)|E|Es|E|Es",
  },
  {
    name: "Susan F. Supv/Nurse",
    cert: "JLCSN",
    tone: "lavender",
    days: "D|X|X|VN~visit|VN~visit|D|Ds|Ds|X|X|VN~visit|VN~visit|D|D",
  },
  {
    name: "Kevin D.",
    cert: "Staff",
    tone: "plain",
    days: "X|E|D|E|E|X|X|E|7-3/3-11~changed|E|E|X|X|E",
  },
  {
    name: "Nate C.",
    cert: "Staff",
    tone: "plain",
    days: "D|D|E|X|X|D/E 3-11~changed|D|D|E|E|X|X|E|D",
  },
  {
    name: "Janet M.",
    cert: "Staff",
    tone: "plain",
    days: "(E)|D|D|D|X|X|E~changed|X|(D)|D|D|E|(E) 3-11~pink|X",
  },
];

/** Day and evening staff each day, counted by hand. */
export const COUNT_CELLS: string[] = [
  "3 / 2",
  "2 / 2",
  "3 / 3",
  "1 / 1",
  "0 / 2",
  "3 / 2",
  "2 / 3",
  "4 / 2",
  "2 / 3",
  "2 / 2",
  "2 / 2",
  "1 / 3",
  "3 / 2",
  "3 / 3",
];
/** Christmas, the one day DubGrid also shows as short. */
export const SHORT_DAYS = [5];
