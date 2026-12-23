import { CellInk, Ink, PageWear, PenLine, PenText, TallyCircle } from "./SheetInk";
import { COUNTS, ROWS, SHORT_DAYS, type SheetRowData } from "./spreadsheet-rows";

const DATES = [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 1, 2];
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const HOLIDAYS: Record<number, string> = { 5: "Christmas", 12: "New Year" };

const isHoliday = (day: number) => day in HOLIDAYS;
// Someone drew the week's thick line down the wrong column for one row.
const startsWeek = (day: number, name = "") => day === 7 || (day === 8 && name === "Kevin D.");

function classes(...names: (string | false)[]) {
  return ["landing-sheet-cell", ...names].filter(Boolean).join(" ");
}

/**
 * The hero's "before": the spreadsheet a facility prints, tapes up and corrects by hand. Its rows line
 * up with the captured schedule beside it, so the wipe changes one into the other.
 */
export function SpreadsheetBefore() {
  return (
    <>
      <div className="landing-sheet">
        <div className="landing-sheet-title">
          <span>December schedule FINAL v7.xlsx</span>
          <span className="landing-sheet-aside">Page 1 of 2</span>
        </div>
        <span className={classes("landing-sheet-rev")}>
          <span>Rev. 12/16</span>
          <span>
            12/18&nbsp; <s>12/19</s> <b className="landing-pen landing-pen-blue">12/21</b>
          </span>
        </span>
        <span className={classes("landing-sheet-range")}>
          Sunday, December 20, 2026 - January 2, 2027
          <span className="landing-sheet-note landing-sheet-aside">
            Laura CAN&rsquo;T do the 29th
            <br />
            told Diane? told Carol?
            <br />
            who can cover ??
          </span>
        </span>
        <span className={classes("landing-sheet-gap", "landing-sheet-inked")}>
          <span className="landing-sheet-note landing-sheet-aside">
            Call Nate re Xmas!!
            <br />
            no answer 12/18
            <br />
            left msg 12/19
          </span>
        </span>
        {DATES.map((date, day) => (
          <span
            key={date}
            className={classes(
              "landing-sheet-day",
              isHoliday(day) && "landing-sheet-day-holiday",
              startsWeek(day) && "landing-sheet-week",
              SHORT_DAYS.includes(day) && "landing-sheet-inked",
            )}
          >
            {isHoliday(day) && <em>{HOLIDAYS[day]}</em>}
            {WEEKDAYS[day % 7]}
            {SHORT_DAYS.includes(day) && (
              <Ink>
                <PenText text="SHORT" pen="red" x={62} y={0} size={18} tilt={14} />
              </Ink>
            )}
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
        <span className={classes("landing-sheet-count-label")}>
          <span>
            <span className="landing-sheet-aside">COUNT </span>DAY / EVE
          </span>
        </span>
        <span className={classes("landing-sheet-count-label")} />
        {COUNTS.map(({ typed, fixed }, day) => (
          <span
            key={DATES[day]}
            className={classes(
              "landing-sheet-count",
              "landing-sheet-inked",
              !!fixed && "landing-sheet-start",
              SHORT_DAYS.includes(day) && "landing-sheet-short",
              startsWeek(day) && "landing-sheet-week",
            )}
          >
            {typed}
            {SHORT_DAYS.includes(day) && (
              <Ink height={27}>
                <TallyCircle />
              </Ink>
            )}
            {fixed && (
              <Ink height={27}>
                <PenLine path="M4 26 39 18" pen="red" />
                <PenText text={fixed} pen="red" x={57} y={30} size={22} />
              </Ink>
            )}
          </span>
        ))}
      </div>
      <div className="landing-sheet-footer">Printed 12/19/26 4:12 PM</div>
      <PageWear />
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
        const mark = row.marks[day];
        const lines = text.split(/(?<=^(?:Ofc 8-3|7-3))\//);
        const isStacked = !!mark?.note && !mark.was && text.length > 5;
        const floated = text.startsWith("(") && text.length < 5;
        return (
          <span
            key={DATES[day]}
            className={classes(
              fill ? `landing-sheet-${fill}` : tone,
              text.length > 5 && "landing-sheet-tight",
              isStacked && "landing-sheet-stacked",
              isHoliday(day) ? "landing-sheet-red" : floated && "landing-sheet-floated",
              startsWeek(day, row.name) && "landing-sheet-week",
              !!mark && "landing-sheet-inked",
              !!(mark?.arrow || mark?.circle) && "landing-sheet-crossing",
              !!mark?.isTypedAtStart && "landing-sheet-start",
            )}
          >
            {!mark?.was && lines.map((line) => <span key={line}>{line}</span>)}
            {mark && <CellInk mark={mark} text={text} />}
          </span>
        );
      })}
    </>
  );
}
