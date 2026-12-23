import { COUNT_CELLS, ROWS, SHORT_DAYS, type SheetRowData } from "./spreadsheet-rows";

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
const startsWeek = (day: number, name = "") => day === 7 || (day === 8 && name === "Kevin D.");

function classes(...names: (string | false)[]) {
  return ["landing-sheet-cell", ...names].filter(Boolean).join(" ");
}

/**
 * The hero's "before": the spreadsheet a facility keeps by hand. Its rows line
 * up with the captured schedule beside it, so the wipe changes one into the other.
 */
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

function SheetRow({ row }: { row: SheetRowData }) {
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
