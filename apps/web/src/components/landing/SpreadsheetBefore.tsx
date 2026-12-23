/**
 * The hero's "before": the spreadsheet a facility keeps by hand. Its rows line
 * up with the captured schedule beside it, so the wipe changes one into the other.
 */
type Row = { name: string; cert: string; tone: "blue" | "lavender" | "plain"; days: string };

// Cells are `text` or `text~fill`; fills are the marks people make by hand.
const ROWS: Row[] = [
  {
    name: "M. SULLIVAN DCSN",
    cert: "JLCSN",
    tone: "blue",
    days: "X|Ofc|Ofc|Ofc|Ofc/H1-330|H~holiday|X|X|Ofc|Ofc|Ofc|Ofc/H1-330|H~holiday|X",
  },
  {
    name: "Tom Crawford Mentor",
    cert: "JLCSN",
    tone: "lavender",
    days: "Ds|Ofc|Ofc/E330-8|X|X|Ds|Ofc|D9-330/VN|Ofc|X|X|Ds|Ds|Ofc",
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
    days: "E|E|Ds|(E)|X|X|Es~changed|D|D|X|X|(D)|D|7-330/5-7",
  },
  {
    name: "Laura Mentor/Supv",
    cert: "JLCSN",
    tone: "lavender",
    days: "Es|X|X/E530-830~changed|(Es)|E|Es|E|X|X|(E)|E|Es|E|Es",
  },
  {
    name: "Susan F. Nurse",
    cert: "JLCSN",
    tone: "lavender",
    days: "D|X|X|VN~visit|VN~visit|D|Ds|Ds|X|X|VN~visit|VN~visit|D|D",
  },
  {
    name: "Kevin D",
    cert: "Staff",
    tone: "plain",
    days: "X|E|D|E|E|X|X|E|7-2:30/5-7~changed|E|E|X|X|E",
  },
  {
    name: "Nate C.",
    cert: "Staff",
    tone: "plain",
    days: "D|D|E|X|X|D/E-8pm~changed|D|D|E|E|X|X|E|D",
  },
  {
    name: "Janet",
    cert: "Staff",
    tone: "plain",
    days: "(E)|D|D|D|X|X|E~changed|X|(D)|D|D|E|(SCE) 3-10~pink|X",
  },
];

const COUNTS = "3 / 3|3 / 2|2.5 / 2|1.5 / 3|1 / 2|2.5 / 1|3 / 3|4 / 2|2.5 / 3|2 / 3|2 / 2|2 / 2.5";
const COUNT_CELLS = [...COUNTS.split("|"), "2 / 2", "3 / 2"];
const SHORT_DAYS = [3, 4, 5];
const DATES = [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 1, 2];
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const HOLIDAYS: Record<number, string> = { 5: "Christmas", 12: "New Year" };
const TABS = [
  "Dec 6-19",
  "Dec 20-Jan 2",
  "Dec 20-Jan 2 (2)",
  "Night",
  "Jan DRAFT",
  "old do not use",
];

const isHoliday = (day: number) => day in HOLIDAYS;
// Someone drew the week's thick line down the wrong column for one row.
const startsWeek = (day: number, name = "") => day === 7 || (day === 8 && name === "Kevin D");

function classes(...names: (string | false)[]) {
  return ["landing-sheet-cell", ...names].filter(Boolean).join(" ");
}

export function SpreadsheetBefore() {
  return (
    <>
      <div className="landing-sheet">
        <div className="landing-sheet-title">
          <span>X</span>December schedule FINAL v7 (use this one).xlsx
        </div>
        {[..."ABCDEFGHIJKLMNOP"].map((letter) => (
          <span key={letter} className={classes("landing-sheet-letter")}>
            {letter}
          </span>
        ))}
        <span className={classes("landing-sheet-rev")}>
          <span>Rev. 12/16</span>
          <span>12/18&nbsp; 12/19</span>
        </span>
        <span className={classes("landing-sheet-range")}>
          Sunday, December 20, 2026 - January 2, 2027
        </span>
        <span className={classes("landing-sheet-gap")} />
        {DATES.map((date, day) => (
          <span
            key={date}
            className={classes(
              "landing-sheet-day",
              isHoliday(day) && "landing-sheet-day-holiday",
              startsWeek(day) && "landing-sheet-week",
            )}
          >
            {isHoliday(day) && <em>{HOLIDAYS[day]}</em>}
            {WEEKDAYS[day % 7]}
          </span>
        ))}
        <span className={classes("landing-sheet-strong")}>Staff</span>
        <span className={classes()} />
        {DATES.map((date, day) => (
          <span
            key={date}
            className={classes(
              "landing-sheet-date",
              isHoliday(day) && "landing-sheet-red",
              startsWeek(day) && "landing-sheet-week",
            )}
          >
            {date}
          </span>
        ))}
        {ROWS.map((row) => (
          <SheetRow key={row.name} row={row} />
        ))}
        <span className={classes("landing-sheet-count-label")}>COUNT DAY / EVE</span>
        <span className={classes("landing-sheet-count-label")} />
        {COUNT_CELLS.map((count, day) => (
          <span
            key={DATES[day]}
            className={classes(
              "landing-sheet-count",
              SHORT_DAYS.includes(day) && "landing-sheet-short",
              startsWeek(day) && "landing-sheet-week",
            )}
          >
            {count}
          </span>
        ))}
      </div>
      <div className="landing-sheet-tabs">
        {TABS.map((tab) => (
          <span key={tab} className={tab === "Dec 20-Jan 2" ? "landing-sheet-tab-open" : undefined}>
            {tab}
          </span>
        ))}
      </div>
    </>
  );
}

function SheetRow({ row }: { row: Row }) {
  const tone = `landing-sheet-${row.tone}`;
  return (
    <>
      <span className={classes("landing-sheet-name", tone)}>{row.name}</span>
      <span className={classes("landing-sheet-cert", tone)}>{row.cert}</span>
      {row.days.split("|").map((cell, day) => {
        const [text = "", fill] = cell.split("~");
        const floated = text.startsWith("(") && text.length < 5;
        return (
          <span
            key={DATES[day]}
            className={classes(
              fill ? `landing-sheet-${fill}` : tone,
              text.length > 5 && "landing-sheet-tight",
              isHoliday(day) ? "landing-sheet-red" : floated && "landing-sheet-floated",
              startsWeek(day, row.name) && "landing-sheet-week",
            )}
          >
            {text}
          </span>
        );
      })}
    </>
  );
}
