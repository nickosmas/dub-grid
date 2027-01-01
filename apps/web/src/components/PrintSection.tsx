import { Fragment, useMemo, type CSSProperties } from "react";
import type { AbsencePillLayout } from "@/lib/absence-pill";
import type {
  AbsenceType,
  AssignmentDefinition,
  CoverageRequirement,
  Employee,
  FocusArea,
  IndicatorType,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftDisplayMode,
} from "@/types";
import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import { buildRowAbsenceRuns } from "@/components/schedule-grid/absenceRuns";
import {
  awayRangeOf,
  awayRunLabel,
  buildRowAwayDays,
  isBeforeRangeFirstDay,
  LEAVING_RUN_LABEL,
  startsRunLabel,
  type AwayRange,
  type RowAwayDays,
} from "@/components/schedule-grid/awayRuns";
import {
  getCrossFocusBadgePalette,
  getFocusAreaInitials,
  stacksShifts,
} from "@/components/schedule-grid/gridHelpers";
import {
  formatDateKey,
  getCertAbbr,
  getEmployeeDisplayName,
  getInitials,
  getRoleAbbrs,
} from "@/lib/utils";
import { DAY_LABELS } from "@/lib/constants";
import {
  buildSectionRequirements,
  buildSectionTotalRows,
} from "@/components/schedule-grid/sectionTotals";
import { getAvatarTone, resolveAvatarSeed } from "@dubgrid/design-tokens";
import { borderColor, FILLED_PILL_BORDER, getReadableTextOnSurface } from "@/lib/colors";
import { buildShiftDisplayParts } from "@/lib/assignable-shifts";
import {
  PrintShiftPill,
  PRINT_PILL_RADIUS,
  type PrintNoteDot,
  type PrintShiftPillProps,
} from "@/components/PrintShiftPill";
import { printInkOn } from "@/components/print-ink";
import {
  PRINT_COVERAGE,
  PRINT_INK,
  PRINT_MONO_BORDER,
  PRINT_MONO_STRIPES,
} from "@/components/print-palette";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { attachedPillSeams, gapBefore, timesMeet } from "@/lib/attached-pill";
import { PRINT_FIT_LINE as FIT_TEXT } from "@/components/print-fit";
import { printType } from "@/components/print-font-sizes";
import { paperContentWidth, printPaper } from "@/components/print-pages";
import { formatAbsenceRunLabel } from "@dubgrid/schedule-core";

/** What a printed cell reads to put the grid's mentored M on a shift. */
export type PrintSegmentsForKey = (
  empId: string,
  date: Date,
) => readonly { isMentored?: boolean | null }[];

// ── Per-section print grid ─────────────────────────────────────────────────

// Every colour here is a literal, since paper is white in either theme. An archived or unknown indicator prints in plain grey.
const PRINT_UNKNOWN_INDICATOR = PRINT_INK.borderStrong;

const PRINT_PILL_GAP = "0.2em";
const CELL_INSET_Y = "0.3em";

const NAME_COLUMN_EM = 18;
// The grid sets names at 14px, the size the print's base size stands for.
const GRID_NAME_PX = 14;

/**
 * A printed day's width as the grid would measure it, so a cell's shifts
 * stack on paper exactly when they would on a grid that narrow.
 */
export function gridEquivalentColumnWidth(
  fontSize: number,
  dayCount: number,
  contentPx: number = paperContentWidth(printPaper("letter")),
): number {
  const dayPx = (contentPx - NAME_COLUMN_EM * fontSize) / dayCount;
  return (dayPx * GRID_NAME_PX) / fontSize;
}

function readableWing(wing: { background: string; color: string }) {
  return { ...wing, color: printInkOn(wing.color, wing.background) };
}

/**
 * An absence prints in its light stripes with the grid's filled-pill edge.
 * A dashed edge on the grid means a draft, so the printout never uses one.
 */
export function printAbsenceFill(absence: AbsenceType, mono = false) {
  if (mono) {
    return { background: PRINT_MONO_STRIPES, color: PRINT_INK.text, border: PRINT_MONO_BORDER };
  }
  const fill = absenceStripeFill(absence.color, false);
  return {
    background: fill.background,
    color: printInkOn(fill.text, fill.background),
    border: FILLED_PILL_BORDER,
  };
}

/**
 * A cell's notes as the marks its last pill prints; an archived or unknown one
 * prints gray. In black and white each is its number in the key.
 */
function printNoteDots(
  marks: ScheduleNoteMark[],
  indicatorTypes: IndicatorType[],
  noteNumbers: ReadonlyMap<number, number> | null,
): PrintNoteDot[] {
  return marks.map((mark) => {
    const indicator = indicatorTypes.find((type) => type.id === mark.indicatorTypeId);
    return {
      id: mark.indicatorTypeId,
      name: indicator?.name ?? "Schedule note",
      color: indicator?.color ?? PRINT_UNKNOWN_INDICATOR,
      number: noteNumbers?.get(mark.indicatorTypeId),
    };
  });
}

/** Someone's Away days, which print as the grid's bar over whatever they hold. */
export function printRowAwayDays(
  employee: Employee,
  dates: readonly Date[],
  context: { awayRanges?: ReadonlyMap<string, AwayRange>; todayKey: string; splitAt?: number },
): { range: AwayRange | null; days: RowAwayDays | null } {
  const range = context.awayRanges?.get(employee.id) ?? awayRangeOf(employee);
  return {
    range,
    days: buildRowAwayDays(
      range,
      dates.map((date) => formatDateKey(date)),
      context.todayKey,
      context.splitAt,
    ),
  };
}

function awayBarLabel(
  employee: Employee,
  range: AwayRange | null,
  dateKey: string,
  absenceTypeMap?: Map<number, AbsenceType>,
): string {
  if (range && isBeforeRangeFirstDay(range, dateKey)) return startsRunLabel(range.firstDay!);
  if (range?.lastDay) return LEAVING_RUN_LABEL;
  const absenceId =
    range?.from != null ? employee.plannedAbsenceTypeId : employee.awayAbsenceTypeId;
  const absence = absenceId != null ? absenceTypeMap?.get(absenceId) : undefined;
  return awayRunLabel(absence ? absence.name || absence.label : null);
}

const LONG_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** Read by a screen reader, and by a PDF's reader, but never seen. */
const READ_ONLY_TEXT: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
};

export interface PrintSectionProps {
  sectionName: string;
  focusAreaId: number;
  employees: Employee[];
  dates: Date[];
  shiftForKey: (empId: string, date: Date) => string | null;
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  absenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  /** A worked cell's absence for the rest of the day (item 45), printed after its shifts. */
  restOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  restOfDayAbsenceLayoutForKey?: (empId: string, date: Date) => AbsencePillLayout | null;
  absenceTypeMap?: Map<number, AbsenceType>;
  getShiftStyle: (type: string, focusAreaName?: string) => AssignmentDefinition;
  assignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  certifications: NamedItem[];
  orgRoles: NamedItem[];
  focusAreas: FocusArea[];
  coverageRequirements?: CoverageRequirement[];
  getCustomShiftTimes?: (
    empId: string,
    date: Date,
  ) => { start: string; end: string; perPill?: { start: string; end: string }[] } | null;
  segmentsForKey?: PrintSegmentsForKey;
  splitAtIndex?: number;
  fontSize: number;
  shiftDisplayMode?: ShiftDisplayMode;
  noteMarksForKey?: (empId: string, date: Date, focusAreaId?: number) => ScheduleNoteMark[];
  indicatorTypes: IndicatorType[];
  awayRanges?: ReadonlyMap<string, AwayRange>;
  todayKey: string;
  /** Black and white: outlines, gray stripes and numbered notes instead of colors. */
  mono: boolean;
  noteNumbers: ReadonlyMap<number, number> | null;
  /** The page's width inside its margins, in CSS px. */
  contentWidth: number;
  /** The rows this page holds, of everyone in the area. */
  from: number;
  to: number;
  /** The area's totals, under its last row. */
  showTallies: boolean;
  /** People away for the whole period (item 54), who sit last under their own heading. */
  awayAllPeriod?: ReadonlyMap<string, string>;
  /** Started on an earlier page. */
  continued: boolean;
}

type CellPill = Omit<PrintShiftPillProps, "variant" | "isNameMode">;

/** One bar across days in a row (items 51e and 52), drawn from its first cell. */
function PrintRunBar({
  label,
  length,
  insetX,
  fill,
  ...marks
}: {
  label: string;
  length: number;
  insetX: string;
  fill: Pick<CSSProperties, "background" | "color" | "border">;
  "data-print-absence-run"?: number;
  "data-print-away-run"?: number;
}) {
  return (
    <div
      {...marks}
      style={{
        position: "absolute",
        top: CELL_INSET_Y,
        bottom: CELL_INSET_Y,
        left: insetX,
        // Day columns share one width, and each day after the first adds its
        // 1px dividing line, which the bar covers as the grid's does.
        right: `calc(${1 - length} * (100% + 1px) + ${insetX})`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 0.5em",
        borderRadius: PRINT_PILL_RADIUS.single,
        ...fill,
      }}
    >
      <span data-print-fit="" style={{ ...FIT_TEXT, textAlign: "center" }}>
        <span style={{ fontSize: printType(0.9), fontWeight: 600 }}>{label}</span>
      </span>
    </div>
  );
}

export function PrintSection({
  sectionName,
  focusAreaId,
  employees,
  dates,
  shiftForKey,
  assignmentIdsForKey,
  absenceTypeIdForKey,
  restOfDayAbsenceTypeIdForKey,
  restOfDayAbsenceLayoutForKey,
  absenceTypeMap,
  getShiftStyle,
  assignments,
  shiftCategories,
  jobs,
  certifications,
  orgRoles,
  focusAreas,
  coverageRequirements,
  getCustomShiftTimes,
  segmentsForKey,
  splitAtIndex,
  fontSize,
  shiftDisplayMode = "code",
  noteMarksForKey,
  indicatorTypes,
  awayRanges,
  todayKey,
  mono,
  noteNumbers,
  contentWidth,
  from,
  to,
  showTallies,
  awayAllPeriod,
  continued,
}: PrintSectionProps) {
  const isNameMode = shiftDisplayMode === "name";
  // Bind focus-area context so label lookups resolve the section-specific definition first.
  const contextualGetShiftStyle = useMemo(
    () => (label: string) => getShiftStyle(label, sectionName),
    [getShiftStyle, sectionName],
  );

  // Look up assignments by ID so cross-focus-area shifts render in their own color
  const assignmentById = useMemo(() => {
    const map = new Map<number, AssignmentDefinition>();
    for (const sc of assignments) map.set(sc.id, sc);
    return map;
  }, [assignments]);

  const getStyleByIdOrLabel = useMemo(
    () =>
      (label: string, codeId?: number): AssignmentDefinition => {
        if (codeId != null) {
          const byId = assignmentById.get(codeId);
          if (byId) return byId;
        }
        return contextualGetShiftStyle(label);
      },
    [assignmentById, contextualGetShiftStyle],
  );
  const categoryById = useMemo(() => {
    const map = new Map<number, ShiftCategory>();
    for (const category of shiftCategories) map.set(category.id, category);
    return map;
  }, [shiftCategories]);
  const jobById = useMemo(() => {
    const map = new Map<number, JobDefinition>();
    for (const job of jobs) map.set(job.id, job);
    return map;
  }, [jobs]);
  const getDisplayPartsByIdOrLabel = useMemo(
    () => (label: string, codeId?: number) => {
      const assignment = getStyleByIdOrLabel(label, codeId);
      const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
      const shift = shiftId != null ? (categoryById.get(shiftId) ?? null) : null;
      const job = assignment.jobId != null ? (jobById.get(assignment.jobId) ?? null) : null;
      return buildShiftDisplayParts({
        shift,
        job,
        assignment,
        shiftDisplayMode,
      });
    },
    [categoryById, getStyleByIdOrLabel, jobById, shiftDisplayMode],
  );

  // The grid counts this section's shifts and the ones every area shares.
  const countable = useMemo(
    () => assignments.filter((sc) => sc.focusAreaId === focusAreaId || sc.focusAreaId == null),
    [assignments, focusAreaId],
  );
  const totalRows = useMemo(
    () =>
      buildSectionTotalRows({
        dates,
        employees,
        assignmentIdsForKey,
        assignmentById,
        countableCodeIds: new Set(countable.map((sc) => sc.id)),
        shiftCategories,
        focusAreas,
        sectionAreaId: focusAreaId,
      }),
    [
      dates,
      employees,
      assignmentIdsForKey,
      assignmentById,
      countable,
      shiftCategories,
      focusAreas,
      focusAreaId,
    ],
  );
  const requirements = useMemo(
    () =>
      buildSectionRequirements({
        dates,
        coverageRequirements,
        sectionAreaId: focusAreaId,
        countable,
      }),
    [dates, coverageRequirements, focusAreaId, countable],
  );

  if (employees.length === 0) return null;

  // Two weeks leave each day half the room, so the pills sit closer to the
  // cell edge.
  const cellInsetX = dates.length > 7 ? "0.2em" : "0.35em";
  const cellH = `${fontSize * 3.4}px`;
  const columnWidth = gridEquivalentColumnWidth(fontSize, dates.length, contentWidth);

  function resolveCellPills(
    empId: string,
    date: Date,
    assignment: string,
  ): { pills: CellPill[]; stacked: boolean } {
    const customTimes = getCustomShiftTimes?.(empId, date) ?? null;
    // An absence carries no assignment id, so a label lookup would resolve it
    // against the assignment list: either finding nothing (printing vacation
    // in the fallback grey) or, worse, an assignment sharing its label and
    // printing someone's day off in that shift's colors.
    const absenceTypeId = absenceTypeIdForKey?.(empId, date) ?? null;
    const absence = absenceTypeId != null ? (absenceTypeMap?.get(absenceTypeId) ?? null) : null;
    if (absence) {
      return {
        pills: [
          {
            primaryLabel: isNameMode ? absence.name || absence.label : assignment,
            time: customTimes,
            ...printAbsenceFill(absence, mono),
          },
        ],
        stacked: false,
      };
    }

    const cellCodeIds = assignmentIdsForKey?.(empId, date) ?? [];
    const segments = segmentsForKey?.(empId, date) ?? [];
    // "/" joins the segments of a worked cell, so it is what splits it into pills.
    const labels = assignment.split("/");
    const spans: { start?: string | null; end?: string | null }[] = [];
    const workedPills: CellPill[] = labels.map((label, li) => {
      const codeId = cellCodeIds[li];
      const style = getStyleByIdOrLabel(label, codeId);
      const entry = codeId != null ? assignmentById.get(codeId) : undefined;
      const displayParts = getDisplayPartsByIdOrLabel(label, codeId);
      const homeFocusArea =
        label !== "X" && entry?.focusAreaId != null && entry.focusAreaId !== focusAreaId
          ? focusAreas.find((fa) => fa.id === entry.focusAreaId)
          : undefined;
      const foreground = homeFocusArea
        ? getReadableTextOnSurface(style.color, style.text)
        : printInkOn(style.text, style.color);
      const ownTime =
        customTimes?.perPill?.[li] ?? (li === 0 && !customTimes?.perPill ? customTimes : null);
      const category =
        entry?.categoryId != null ? (categoryById.get(entry.categoryId) ?? null) : null;
      spans.push({
        start: ownTime?.start || entry?.defaultStartTime || category?.startTime,
        end: ownTime?.end || entry?.defaultEndTime || category?.endTime,
      });
      return {
        primaryLabel: displayParts.primaryLabel,
        secondaryLabel: displayParts.secondaryLabel,
        time: labels.length === 1 ? customTimes : ownTime,
        // A filled pill has no visible edge on the grid; a shift from another
        // area is white, edged in its own text color.
        background: homeFocusArea || mono ? PRINT_INK.surface : style.color,
        color: mono ? PRINT_INK.text : foreground,
        border: mono
          ? PRINT_MONO_BORDER
          : homeFocusArea
            ? `1px solid ${borderColor(foreground)}`
            : FILLED_PILL_BORDER,
        wing: homeFocusArea
          ? {
              initials: getFocusAreaInitials(homeFocusArea.name),
              ...(mono
                ? { background: PRINT_INK.border, color: PRINT_INK.text }
                : readableWing(getCrossFocusBadgePalette(style))),
            }
          : null,
        mentored: segments[li]?.isMentored === true,
      };
    });

    // The absence beside the shifts prints in time order with the time it
    // covers (item 50d): first when they arrived late. An untimed one, saved
    // before then, prints last with no time.
    const restOfDayAbsenceTypeId = restOfDayAbsenceTypeIdForKey?.(empId, date) ?? null;
    const absenceLayout = restOfDayAbsenceLayoutForKey?.(empId, date) ?? null;
    const restOfDay =
      restOfDayAbsenceTypeId != null ? (absenceTypeMap?.get(restOfDayAbsenceTypeId) ?? null) : null;
    const absencePill: CellPill | null = restOfDay
      ? {
          primaryLabel: isNameMode ? restOfDay.name || restOfDay.label : restOfDay.label,
          time: null,
          timeLabel: absenceLayout?.shortTime ?? null,
          ...printAbsenceFill(restOfDay, mono),
        }
      : null;
    const absenceFirst = !!absencePill && !!absenceLayout?.first;
    const pills: CellPill[] = absencePill
      ? absenceFirst
        ? [absencePill, ...workedPills]
        : [...workedPills, absencePill]
      : workedPills;
    // Pills stack where the grid would stack them at this column's width, and
    // three always do.
    const stacked = pills.length >= 3 || stacksShifts(columnWidth, pills.length, isNameMode);
    const axis = stacked ? "stacked" : "side-by-side";
    // Pills touch only when connected in time: a shift that runs straight into
    // the next, or a shift and the absence that meets it.
    const shiftJoins = spans.slice(1).map((span, li) => timesMeet(spans[li].end, span.start));
    const absenceJoins = absencePill ? [absenceLayout?.joinsShift ?? true] : [];
    const seams = attachedPillSeams(
      axis,
      absenceFirst ? [...absenceJoins, ...shiftJoins] : [...shiftJoins, ...absenceJoins],
    );
    return {
      pills: pills.map((pill, pi) => ({
        ...pill,
        seams: seams[pi],
        spacing: gapBefore(pi, seams[pi], axis, PRINT_PILL_GAP),
      })),
      stacked,
    };
  }

  const firstAwayAllPeriod = employees.findIndex((employee) => awayAllPeriod?.has(employee.id));

  const lineBetweenDays = (index: number) =>
    `1px solid ${splitAtIndex !== undefined && index === splitAtIndex ? PRINT_INK.divider : PRINT_INK.border}`;

  return (
    <div data-print-section="" style={{ paddingBottom: to >= employees.length ? "1.6em" : 0 }}>
      <h3
        style={{
          margin: 0,
          fontSize: "1.5em",
          fontWeight: 600,
          color: PRINT_INK.heading,
          lineHeight: 1.2,
          paddingBottom: "0.4em",
        }}
      >
        {sectionName}
        {continued && <span style={{ fontWeight: 400, color: PRINT_INK.muted }}> (continued)</span>}
      </h3>

      <table
        aria-label={continued ? `${sectionName}, continued` : sectionName}
        style={{
          width: "100%",
          tableLayout: "fixed",
          borderCollapse: "separate",
          borderSpacing: 0,
          background: PRINT_INK.surface,
          border: `1px solid ${PRINT_INK.border}`,
          borderRadius: "0.55em",
          overflow: "hidden",
        }}
      >
        <colgroup>
          <col style={{ width: `${NAME_COLUMN_EM}em` }} />
          {dates.map((date) => (
            <col key={formatDateKey(date)} />
          ))}
        </colgroup>

        <thead>
          <tr>
            <th
              scope="col"
              style={{
                textAlign: "left",
                padding: "0.55em 0.85em",
                fontWeight: 600,
                fontSize: printType(0.85),
                color: PRINT_INK.muted,
                letterSpacing: "0.04em",
                borderRight: `1px solid ${PRINT_INK.border}`,
                borderBottom: `1px solid ${PRINT_INK.divider}`,
                background: PRINT_INK.headerFill,
              }}
            >
              Staff
            </th>
            {dates.map((date, i) => (
              <th
                key={formatDateKey(date)}
                scope="col"
                aria-label={LONG_DATE.format(date)}
                style={{
                  textAlign: "center",
                  padding: "0.4em 0",
                  fontWeight: 400,
                  borderLeft: lineBetweenDays(i),
                  borderBottom: `1px solid ${PRINT_INK.divider}`,
                }}
              >
                <div
                  style={{
                    fontSize: printType(0.85),
                    fontWeight: 600,
                    color: PRINT_INK.muted,
                    letterSpacing: "0.04em",
                  }}
                >
                  {DAY_LABELS[date.getDay()]}
                </div>
                <div
                  style={{
                    fontSize: "1.15em",
                    fontWeight: 700,
                    color: PRINT_INK.text,
                    lineHeight: 1.2,
                  }}
                >
                  {/* The month, where the dates move into the next one. */}
                  {i > 0 && date.getDate() === 1 ? MONTH_DAY.format(date) : date.getDate()}
                </div>
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {employees.slice(from, to).map((emp, ri) => {
            // Always compact, as on the grid: a name cell has no room for a full name.
            const certAbbr = getCertAbbr(emp.certificationId, certifications, true);
            const displayName = getEmployeeDisplayName(emp);
            const rowLine = ri > 0 ? `1px solid ${PRINT_INK.border}` : undefined;
            // Whole-day absences on days in a row print as one bar per week (item 52).
            const absenceRuns = buildRowAbsenceRuns(
              emp.id,
              dates,
              {
                shiftForKey,
                absenceTypeIdForKey,
                hasAbsenceType: (absenceTypeId) => !!absenceTypeMap?.has(absenceTypeId),
              },
              splitAtIndex,
            );
            const away = printRowAwayDays(emp, dates, {
              awayRanges,
              todayKey,
              splitAt: splitAtIndex,
            });

            return (
              <Fragment key={emp.id}>
                {from + ri === firstAwayAllPeriod && (
                  <tr data-print-away-group="">
                    <th
                      scope="colgroup"
                      colSpan={dates.length + 1}
                      style={{
                        textAlign: "left",
                        padding: "0.35em 0.85em",
                        fontSize: printType(0.85),
                        fontWeight: 400,
                        color: PRINT_INK.muted,
                        background: PRINT_INK.headerFill,
                        borderTop: rowLine,
                      }}
                    >
                      <span style={{ fontWeight: 600, color: PRINT_INK.text }}>
                        Away all period
                      </span>{" "}
                      · {awayAllPeriod?.size}
                    </th>
                  </tr>
                )}
                <tr data-print-row="">
                  <th
                    scope="row"
                    style={{
                      padding: 0,
                      textAlign: "left",
                      fontWeight: 400,
                      borderTop: rowLine,
                      borderRight: `1px solid ${PRINT_INK.border}`,
                    }}
                  >
                    <div
                      style={{
                        padding: "0.3em 0.6em 0.3em 0.85em",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5em",
                        minWidth: 0,
                        minHeight: cellH,
                      }}
                    >
                      <PrintAvatar employee={emp} name={displayName} mono={mono} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span data-print-fit="" style={{ ...FIT_TEXT, whiteSpace: "normal" }}>
                          <span
                            style={{
                              fontWeight: 600,
                              color: PRINT_INK.text,
                              lineHeight: 1.1,
                              fontSize:
                                displayName.length > 25
                                  ? printType(0.85)
                                  : displayName.length > 18
                                    ? "0.95em"
                                    : "1em",
                            }}
                          >
                            {displayName}
                          </span>
                        </span>
                        {emp.roleIds.length > 0 && (
                          <span data-print-fit="" style={{ ...FIT_TEXT, marginTop: "0.1em" }}>
                            <span style={{ fontSize: printType(0.85), color: PRINT_INK.muted }}>
                              {getRoleAbbrs(emp.roleIds, orgRoles, true).join(", ")}
                            </span>
                          </span>
                        )}
                      </div>
                      {certAbbr && certAbbr !== "-" && (
                        <span
                          style={{
                            fontSize: printType(0.85),
                            color: PRINT_INK.muted,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          {certAbbr}
                        </span>
                      )}
                    </div>
                  </th>

                  {dates.map((date, di) => {
                    // Nothing else shows on a day someone is away, as on the grid.
                    const awayDay = away.days?.runs[di] ?? null;
                    const awayLabel = awayDay
                      ? awayBarLabel(emp, away.range, formatDateKey(date), absenceTypeMap)
                      : null;
                    const assignment = awayDay ? null : shiftForKey(emp.id, date);
                    const runDay = awayDay ? null : absenceRuns.days[di];
                    const run = runDay ? absenceRuns.runs[runDay.runIndex] : null;
                    const runAbsence = run
                      ? (absenceTypeMap?.get(run.absenceTypeId) ?? null)
                      : null;
                    const { pills, stacked } =
                      !runDay && assignment && assignment !== "OFF"
                        ? resolveCellPills(emp.id, date, assignment)
                        : { pills: [], stacked: false };

                    return (
                      <td
                        key={formatDateKey(date)}
                        style={{
                          padding: 0,
                          verticalAlign: "middle",
                          borderTop: rowLine,
                          borderLeft: lineBetweenDays(di),
                        }}
                      >
                        <div
                          data-print-cell-layout={stacked ? "stacked" : undefined}
                          style={{
                            minHeight: cellH,
                            display: "flex",
                            flexDirection: stacked ? "column" : "row",
                            alignItems: "stretch",
                            justifyContent: "center",
                            padding: `${CELL_INSET_Y} ${cellInsetX}`,
                            position: "relative",
                          }}
                        >
                          {awayDay?.position === "start" && awayLabel && (
                            <PrintRunBar
                              data-print-away-run={awayDay.length}
                              label={awayLabel}
                              length={awayDay.length}
                              insetX={cellInsetX}
                              fill={{
                                background: PRINT_INK.quietFill,
                                color: PRINT_INK.text,
                                border: mono ? PRINT_MONO_BORDER : FILLED_PILL_BORDER,
                              }}
                            />
                          )}
                          {runDay?.position === "start" && runAbsence && (
                            <PrintRunBar
                              data-print-absence-run={runDay.length}
                              label={formatAbsenceRunLabel(
                                runAbsence.name || runAbsence.label,
                                runDay.length,
                              )}
                              length={runDay.length}
                              insetX={cellInsetX}
                              fill={printAbsenceFill(runAbsence, mono)}
                            />
                          )}
                          {/* A bar is drawn once; its later days still read as away or absent. */}
                          {awayDay && awayDay.position !== "start" && (
                            <span style={READ_ONLY_TEXT}>{awayLabel}</span>
                          )}
                          {runDay && runDay.position !== "start" && runAbsence && (
                            <span style={READ_ONLY_TEXT}>
                              {runAbsence.name || runAbsence.label}
                            </span>
                          )}
                          {pills.map((pill, pi) => (
                            <PrintShiftPill
                              key={pi}
                              {...pill}
                              variant={pills.length === 1 ? "single" : "multi"}
                              isNameMode={isNameMode}
                              notes={
                                pi === pills.length - 1
                                  ? printNoteDots(
                                      noteMarksForKey?.(emp.id, date, focusAreaId) ?? [],
                                      indicatorTypes,
                                      noteNumbers,
                                    )
                                  : undefined
                              }
                            />
                          ))}
                          {!runDay && assignment === "OFF" && (
                            <span
                              style={{
                                alignSelf: "center",
                                margin: "auto",
                                fontSize: printType(0.75),
                                fontWeight: 600,
                                letterSpacing: "0.06em",
                                color: PRINT_INK.faint,
                              }}
                            >
                              OFF
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </Fragment>
            );
          })}

          {(showTallies ? totalRows : []).map((row, ci) => (
            <TallyRow
              key={row.categoryId}
              label={row.label}
              height={`${fontSize * 2.4}px`}
              lineBetweenDays={lineBetweenDays}
              counts={row.counts}
              needed={requirements.map((day) => day[row.categoryId] ?? 0)}
              mono={mono}
              isFirst={ci === 0}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The person's face as the grid draws it, with initials no smaller than any
 * other printed text. The name beside it says who they are.
 */
function PrintAvatar({
  employee,
  name,
  mono,
}: {
  employee: Employee;
  name: string;
  mono: boolean;
}) {
  const tone = getAvatarTone(resolveAvatarSeed(employee), false, employee.avatarColor);
  return (
    <span
      aria-hidden="true"
      data-print-avatar=""
      style={{
        width: "max(1.72em, 20px)",
        height: "max(1.72em, 20px)",
        boxSizing: "border-box",
        borderRadius: "50%",
        background: mono ? PRINT_INK.surface : tone.background,
        color: mono ? PRINT_INK.text : tone.textColor,
        border: mono ? PRINT_MONO_BORDER : undefined,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        lineHeight: 1,
      }}
    >
      <span style={{ fontSize: printType(0.71), fontWeight: 600 }}>{getInitials(name)}</span>
    </span>
  );
}

function TallyRow({
  label,
  height,
  lineBetweenDays,
  counts,
  needed,
  mono,
  isFirst,
}: {
  label: string;
  height: string;
  lineBetweenDays: (index: number) => string;
  counts: number[];
  /** How many people each day needs, or 0 where nothing says. */
  needed: number[];
  mono: boolean;
  isFirst: boolean;
}) {
  const rowLine = `1px solid ${PRINT_INK.border}`;
  return (
    <tr data-print-tally-row="">
      <th
        scope="row"
        style={{
          textAlign: "left",
          padding: "0.3em 0.85em",
          height,
          borderRight: rowLine,
          borderTop: isFirst ? `1px solid ${PRINT_INK.borderStrong}` : rowLine,
        }}
      >
        <span data-print-fit="" style={FIT_TEXT}>
          <span
            style={{
              fontSize: printType(0.8),
              fontWeight: 700,
              color: PRINT_INK.muted,
              letterSpacing: "0.04em",
            }}
          >
            {label}
          </span>
        </span>
      </th>
      {counts.map((count, i) => {
        const required = needed[i];
        const tone = count >= required ? PRINT_COVERAGE.met : PRINT_COVERAGE.short;
        return (
          <td
            key={i}
            data-print-tally-count={count}
            style={{
              textAlign: "center",
              padding: 0,
              height,
              borderLeft: lineBetweenDays(i),
              borderTop: isFirst ? `1px solid ${PRINT_INK.borderStrong}` : rowLine,
              fontSize: printType(0.85),
              fontWeight: 600,
              color: PRINT_INK.muted,
              ...(required > 0 && !mono ? tone : null),
            }}
          >
            {/* Paper has no hover, so a count with a requirement carries it. */}
            {required > 0 ? `${count}/${required}` : count > 0 ? count : "-"}
          </td>
        );
      })}
    </tr>
  );
}
