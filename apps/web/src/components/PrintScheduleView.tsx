"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { Dialog } from "@base-ui/react/dialog";
import type { AssignmentDefinition, Employee, FocusArea, IndicatorType } from "@/types";
import { formatDateKey } from "@/lib/utils";
import { Button } from "@/components/Button";
import { CloseButton } from "@/components/ui/CloseButton";
import { SpanTabs } from "@/components/ui/span-tabs";
import type { PrintConfig } from "@/components/print-config";
import { PRINT_FONT_SIZES, printType } from "@/components/print-font-sizes";
import { printRowAwayDays, PrintSection, type PrintSectionProps } from "@/components/PrintSection";
import { printKeyBlocks, type PrintedMarks } from "@/components/PrintKey";
import { PRINT_INK } from "@/components/print-palette";
import { fitPrintText } from "@/components/print-fit";
import { formatPrintedAt, formatPrintRange, printPeriodDates } from "@/components/print-dates";
import {
  CSS_PX_PER_IN,
  paginatePrint,
  paperContentHeight,
  paperContentWidth,
  printPaper,
  PRINT_MARGIN_IN,
  type PrintPageItem,
} from "@/components/print-pages";
import { orderAwayAllPeriod } from "@/components/schedule-grid/awayAllPeriod";
import { buildShiftDisplayParts } from "@/lib/assignable-shifts";
import { DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";

export { gridEquivalentColumnWidth } from "@/components/PrintSection";

// public/lockup.png is the symbol and a 16 px wordmark at 8x (616x192),
// padded so its center is the wordmark's optical center: centering it in a
// row lines it up with the separator and the organization name.
const LOCKUP_HEIGHT_EM = 192 / 128;

const NO_INDICATORS: IndicatorType[] = [];

const PAGE_TEXT: CSSProperties = {
  background: PRINT_INK.surface,
  color: PRINT_INK.text,
  fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
  fontVariantNumeric: "tabular-nums",
  lineHeight: 1.3,
};

/** One area's rows over one printed period. */
interface PrintAreaPeriod {
  period: number;
  focusArea: FocusArea;
  employees: Employee[];
  awayAllPeriod: ReadonlyMap<string, string>;
  dates: Date[];
  startsPage: boolean;
}

type SharedSectionProps = Pick<
  PrintSectionProps,
  | "shiftForKey"
  | "assignmentIdsForKey"
  | "absenceTypeIdForKey"
  | "restOfDayAbsenceTypeIdForKey"
  | "restOfDayAbsenceLayoutForKey"
  | "absenceTypeMap"
  | "getShiftStyle"
  | "assignments"
  | "shiftCategories"
  | "jobs"
  | "certifications"
  | "orgRoles"
  | "focusAreas"
  | "coverageRequirements"
  | "openShifts"
  | "getCustomShiftTimes"
  | "segmentsForKey"
  | "shiftDisplayMode"
  | "noteMarksForKey"
  | "awayRanges"
>;

interface PrintScheduleViewProps extends SharedSectionProps {
  orgName?: string;
  config: PrintConfig;
  /** In the order the grid lists them. */
  employees: Employee[];
  allEmployees: Employee[];
  indicatorTypes?: IndicatorType[];
  focusAreaLabel?: string;
  dayOffAbsenceTypeId?: number | null;
  todayKey?: string;
  timeZone?: string | null;
  /** What to say on the pages that hold these days, such as that they aren't published. */
  noticesFor?: (dateKeys: readonly string[]) => string[];
  onConfigChange?: (config: PrintConfig) => void;
  /** Back to the print choices. */
  onBack?: () => void;
  onClose: () => void;
  /** Drawn by the browser's own Print, which has already started. */
  printingNow?: boolean;
  returnFocus?: RefObject<HTMLElement | null>;
}

function PageHeader({
  orgName,
  range,
  printedAt,
  notices,
  fontSize,
}: {
  orgName?: string;
  range: string;
  printedAt: string;
  notices: string[];
  fontSize: number;
}) {
  return (
    <div data-print-header="" style={{ paddingBottom: "1.1em" }}>
      <div
        style={{
          paddingBottom: "0.6em",
          borderBottom: `1px solid ${PRINT_INK.divider}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", lineHeight: 1 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- printed at its own size */}
          <img
            src="/lockup.png"
            alt="dubgrid"
            style={{ display: "block", width: "auto", height: fontSize * 1.6 * LOCKUP_HEIGHT_EM }}
          />
          {orgName && (
            <span
              style={{
                marginLeft: 7,
                paddingLeft: 7,
                borderLeft: `1px solid ${PRINT_INK.brandRule}`,
                color: PRINT_INK.muted,
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              {orgName}
            </span>
          )}
          <span
            data-printed-at=""
            style={{ marginLeft: "auto", fontSize: printType(0.85), color: PRINT_INK.muted }}
          >
            Printed {printedAt}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            flexWrap: "wrap",
            gap: "0.2em 1em",
            paddingTop: "0.3em",
          }}
        >
          <span style={{ fontSize: "1.3em", fontWeight: 600 }}>Schedule: {range}</span>
          {notices.map((notice) => (
            <span key={notice} data-print-notice="" style={{ fontWeight: 600 }}>
              {notice}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function PageFooter({ page, count }: { page: number; count: number }) {
  return (
    <div
      data-print-footer=""
      style={{
        paddingTop: "0.5em",
        textAlign: "right",
        fontSize: printType(0.85),
        color: PRINT_INK.muted,
      }}
    >
      Page {page} of {count}
    </div>
  );
}

const heightOf = (element: Element | null | undefined) =>
  element?.getBoundingClientRect().height ?? 0;

const PAGE_SLACK_PX = 3;

/** Reads the unbroken copy's heights and breaks it into pages. */
function measurePages(
  root: HTMLElement,
  pageHeight: number,
  sections: readonly PrintAreaPeriod[],
): PrintPageItem[][] {
  const sizes = Array.from(root.querySelectorAll<HTMLElement>("[data-print-section]")).map(
    (section, index) => {
      // The heading over people away all period stays with the first of them.
      const rows = Array.from(section.querySelectorAll("[data-print-row]"), (row) => {
        const above = row.previousElementSibling;
        return heightOf(row) + (above?.matches("[data-print-away-group]") ? heightOf(above) : 0);
      });
      const firstRow = section.querySelector("[data-print-row]")?.getBoundingClientRect();
      const lead = firstRow ? firstRow.top - section.getBoundingClientRect().top : 0;
      const body = rows.reduce((total, row) => total + row, 0);
      return {
        lead,
        rows,
        foot: Math.max(0, heightOf(section) - lead - body),
        startsPage: sections[index]?.startsPage,
      };
    },
  );
  const headers = Array.from(root.querySelectorAll("[data-print-header]"), heightOf);
  return paginatePrint({
    // Spare pixels for a split table's own bottom edge and for rounding.
    height:
      pageHeight -
      Math.max(0, ...headers) -
      heightOf(root.querySelector("[data-print-footer]")) -
      PAGE_SLACK_PX,
    sections: sizes,
    keys: Array.from(root.querySelectorAll("[data-print-legend]"), heightOf),
  });
}

/** Long enough for a slow connection; past it the schedule prints without its logo. */
const ASSET_WAIT_MS = 4000;

/** Waits for the page's fonts and pictures, or is null when they are ready. */
function pendingPrintAssets(root: HTMLElement): Promise<unknown> | null {
  const images = Array.from(root.querySelectorAll("img")).filter((image) => !image.complete);
  const fontsLoading = document.fonts?.status === "loading";
  if (images.length === 0 && !fontsLoading) return null;
  const ready = Promise.all([
    document.fonts?.ready,
    ...images.map(
      (image) =>
        new Promise<void>((resolve) => {
          image.addEventListener("load", () => resolve(), { once: true });
          image.addEventListener("error", () => resolve(), { once: true });
        }),
    ),
  ]);
  return Promise.race([ready, new Promise((resolve) => setTimeout(resolve, ASSET_WAIT_MS))]);
}

export default function PrintScheduleView({
  orgName,
  config,
  employees,
  allEmployees,
  indicatorTypes = NO_INDICATORS,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
  dayOffAbsenceTypeId = null,
  todayKey: givenTodayKey,
  timeZone = null,
  noticesFor,
  onConfigChange,
  onBack,
  onClose,
  printingNow = false,
  returnFocus,
  ...sectionProps
}: PrintScheduleViewProps) {
  const {
    focusAreas,
    assignments,
    shiftCategories,
    jobs,
    shiftForKey,
    assignmentIdsForKey,
    absenceTypeIdForKey,
    restOfDayAbsenceTypeIdForKey,
    absenceTypeMap,
    segmentsForKey,
    noteMarksForKey,
    awayRanges,
    shiftDisplayMode = "code",
  } = sectionProps;
  const isNameMode = shiftDisplayMode === "name";
  const { fontSize, selectedFocusAreas, spanWeeks, starts } = config;
  const mono = config.color === "mono";
  const paper = printPaper(config.paper);
  const contentWidth = paperContentWidth(paper);
  const splitAtIndex = spanWeeks === 2 ? 7 : undefined;
  const [openedOn] = useState(() => formatDateKey(new Date()));
  const todayKey = givenTodayKey ?? openedOn;

  const periods = useMemo(
    () => starts.map((start) => printPeriodDates(start, spanWeeks)),
    [starts, spanWeeks],
  );
  const wholeRange = useMemo(() => {
    const first = periods[0];
    const last = periods[periods.length - 1];
    return formatPrintRange(first[0], last[last.length - 1]);
  }, [periods]);

  // Each printed area with its rows, as the grid orders them: everyone home
  // there with something in the period, then anyone working one of its shifts
  // as a guest, and anyone away for all of it last.
  const sections = useMemo(() => {
    const areas = focusAreas.filter((area) => selectedFocusAreas.includes(area.name));
    return periods.flatMap((dates, period): PrintAreaPeriod[] => {
      const isAwayIn = (employee: Employee) =>
        !!printRowAwayDays(employee, dates, { awayRanges, todayKey }).days?.runs.some(Boolean);
      return areas
        .map((focusArea) => {
          const ownCodeIds = new Set(
            assignments.filter((code) => code.focusAreaId === focusArea.id).map((code) => code.id),
          );
          const home = employees.filter(
            (employee) =>
              employee.focusAreaIds.includes(focusArea.id) &&
              (dates.some((date) => {
                const label = shiftForKey(employee.id, date);
                return !!label && label !== "OFF";
              }) ||
                isAwayIn(employee)),
          );
          const guests = allEmployees.filter(
            (employee) =>
              employee.focusAreaIds.length > 0 &&
              !employee.focusAreaIds.includes(focusArea.id) &&
              dates.some((date) =>
                (assignmentIdsForKey?.(employee.id, date) ?? []).some((id) => ownCodeIds.has(id)),
              ),
          );
          const ordered = orderAwayAllPeriod([...home, ...guests], {
            dates,
            awayRanges,
            absenceTypeIdForKey,
            assignmentIdsForKey,
            dayOffAbsenceTypeId,
            absenceName: (id) => absenceTypeMap?.get(id)?.name || "Absence",
          });
          return { period, focusArea, ...ordered, dates, startsPage: false };
        })
        .filter((section) => section.employees.length > 0)
        .map((section, index) => ({ ...section, startsPage: period > 0 && index === 0 }));
    });
  }, [
    focusAreas,
    selectedFocusAreas,
    periods,
    awayRanges,
    todayKey,
    assignments,
    employees,
    allEmployees,
    shiftForKey,
    assignmentIdsForKey,
    absenceTypeIdForKey,
    dayOffAbsenceTypeId,
    absenceTypeMap,
  ]);

  const printed = useMemo((): PrintedMarks => {
    const codeIds = new Set<number>();
    const areaIds = new Set<number>();
    const noteIds = new Set<number>();
    const absenceIds = new Set<number>();
    const codeById = new Map(assignments.map((code) => [code.id, code]));
    let mentored = false;
    for (const { focusArea, employees: rows, dates } of sections) {
      for (const employee of rows) {
        const away = printRowAwayDays(employee, dates, { awayRanges, todayKey }).days;
        dates.forEach((date, index) => {
          if (away?.runs[index]) return;
          const absenceId = absenceTypeIdForKey?.(employee.id, date) ?? null;
          for (const id of [absenceId, restOfDayAbsenceTypeIdForKey?.(employee.id, date)]) {
            if (id != null && absenceTypeMap?.has(id)) absenceIds.add(id);
          }
          for (const mark of noteMarksForKey?.(employee.id, date, focusArea.id) ?? []) {
            noteIds.add(mark.indicatorTypeId);
          }
          if (absenceId != null) return;
          for (const id of assignmentIdsForKey?.(employee.id, date) ?? []) {
            const code = codeById.get(id);
            if (!code || code.label === "OFF") continue;
            codeIds.add(id);
            if (
              code.label !== "X" &&
              code.focusAreaId != null &&
              code.focusAreaId !== focusArea.id
            ) {
              areaIds.add(code.focusAreaId);
            }
          }
          if (segmentsForKey?.(employee.id, date).some((segment) => segment.isMentored)) {
            mentored = true;
          }
        });
      }
    }
    return {
      codes: assignments.filter((code) => codeIds.has(code.id)),
      areas: focusAreas.filter((area) => areaIds.has(area.id)),
      indicators: indicatorTypes.filter((type) => noteIds.has(type.id)),
      absences: Array.from(absenceTypeMap?.values() ?? [])
        .filter((absence) => absenceIds.has(absence.id))
        .sort((left, right) => left.sortOrder - right.sortOrder),
      mentored,
    };
  }, [
    sections,
    assignments,
    focusAreas,
    indicatorTypes,
    awayRanges,
    todayKey,
    absenceTypeIdForKey,
    restOfDayAbsenceTypeIdForKey,
    absenceTypeMap,
    noteMarksForKey,
    assignmentIdsForKey,
    segmentsForKey,
  ]);

  const noteNumbers = useMemo(
    () =>
      mono
        ? new Map(printed.indicators.map((indicator, index) => [indicator.id, index + 1]))
        : null,
    [mono, printed.indicators],
  );

  const keyBlocks = useMemo(() => {
    // The key names each code the way its pills print it ("D·s", not "DS").
    const labelParts = (code: AssignmentDefinition) => {
      const shiftId = code.shiftId ?? code.categoryId ?? null;
      const shift = shiftCategories.find((category) => category.id === shiftId) ?? null;
      const job = jobs.find((entry) => entry.id === code.jobId) ?? null;
      return buildShiftDisplayParts({ shift, job, assignment: code, shiftDisplayMode });
    };
    return sections.length === 0
      ? []
      : printKeyBlocks({
          marks: printed,
          focusAreas,
          focusAreaLabel,
          isNameMode,
          mono,
          noteNumbers,
          labelParts,
        });
  }, [
    sections.length,
    printed,
    focusAreas,
    focusAreaLabel,
    isNameMode,
    mono,
    noteNumbers,
    shiftCategories,
    jobs,
    shiftDisplayMode,
  ]);

  const headings = useMemo(
    () =>
      periods.map((dates) => ({
        range: formatPrintRange(dates[0], dates[dates.length - 1]),
        notices: noticesFor?.(dates.map((date) => formatDateKey(date))) ?? [],
      })),
    [periods, noticesFor],
  );

  // What the page breaks depend on: a new one lays the pages out again. Fonts
  // that arrive late change every width, so they make a new one too.
  const [fontsSettled, setFontsSettled] = useState(0);
  const model = useMemo(
    () => ({ sections, keyBlocks, headings, fontSize, paper, fontsSettled }),
    [sections, keyBlocks, headings, fontSize, paper, fontsSettled],
  );
  const [layout, setLayout] = useState<{ model: object; pages: PrintPageItem[][] } | null>(null);
  const pages = layout?.model === model ? layout.pages : null;
  const isEmpty = sections.length === 0;

  const [measureEl, setMeasureEl] = useState<HTMLDivElement | null>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const scrollTop = useRef(0);

  // Everything is laid out once unbroken at the printed width, measured, and
  // then drawn again as pages, all before the browser paints.
  useLayoutEffect(() => {
    if (!measureEl) return;
    fitPrintText(measureEl);
    const next = measurePages(measureEl, paperContentHeight(paper), model.sections);
    setLayout({ model, pages: next });
  }, [measureEl, model, paper]);

  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts?.addEventListener) return;
    const settle = () => setFontsSettled((count) => count + 1);
    fonts.addEventListener("loadingdone", settle);
    return () => fonts.removeEventListener("loadingdone", settle);
  }, []);

  useLayoutEffect(() => {
    if (!scrollEl || !pages) return;
    fitPrintText(scrollEl);
    scrollEl.scrollTop = scrollTop.current;
  }, [scrollEl, pages]);

  // The sheet shrinks to the room there is, and prints at its own size.
  const [scale, setScale] = useState(1);
  const paperWidthPx = paper.widthIn * CSS_PX_PER_IN;
  useLayoutEffect(() => {
    if (!scrollEl) return;
    const fit = () => {
      const style = getComputedStyle(scrollEl);
      const room =
        scrollEl.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setScale(room > 0 ? Math.min(1, room / paperWidthPx) : 1);
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(scrollEl);
    return () => observer.disconnect();
  }, [scrollEl, paperWidthPx]);

  // Covers the browser's own Print as well as the button: the pages say when
  // they were printed, and a saved PDF is named for the schedule.
  const [printedAt, setPrintedAt] = useState(() => new Date());
  const alreadyPrinting = useRef(printingNow);
  const documentTitle = [orgName, "schedule", wholeRange].filter(Boolean).join(" ");
  useEffect(() => {
    let pageTitle: string | null = null;
    const before = () => {
      pageTitle ??= document.title;
      document.title = documentTitle;
      flushSync(() => setPrintedAt(new Date()));
    };
    const restoreTitle = () => {
      if (pageTitle !== null) document.title = pageTitle;
      pageTitle = null;
    };
    const after = () => {
      alreadyPrinting.current = false;
      restoreTitle();
    };
    if (alreadyPrinting.current) {
      pageTitle = document.title;
      document.title = documentTitle;
    }
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      restoreTitle();
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [documentTitle]);

  const handlePrint = useCallback(() => {
    const pending = scrollEl ? pendingPrintAssets(scrollEl) : null;
    if (!pending) {
      window.print();
      return;
    }
    return pending.then(() => window.print());
  }, [scrollEl]);

  const printButtonRef = useRef<HTMLButtonElement>(null);
  const sharedSection = {
    ...sectionProps,
    shiftDisplayMode,
    indicatorTypes,
    splitAtIndex,
    fontSize,
    todayKey,
    mono,
    noteNumbers,
    contentWidth,
  };
  const printedAtLabel = formatPrintedAt(printedAt, timeZone);
  const everyNotice = Array.from(new Set(headings.flatMap((heading) => heading.notices)));

  /** A page's dates: its own period's, or the whole range where it holds only the key. */
  const headingOf = (items: PrintPageItem[]) => {
    const first = items.find((item) => item.kind === "section");
    return first?.kind === "section"
      ? headings[sections[first.section].period]
      : { range: wholeRange, notices: headings.length === 1 ? headings[0].notices : [] };
  };

  const renderSection = (index: number, from: number, to: number, foot: boolean) => {
    const section = sections[index];
    return (
      <PrintSection
        key={`${section.period}-${section.focusArea.id}`}
        {...sharedSection}
        sectionName={section.focusArea.name}
        focusAreaId={section.focusArea.id}
        employees={section.employees}
        awayAllPeriod={section.awayAllPeriod}
        dates={section.dates}
        from={from}
        to={to}
        showTallies={foot}
        continued={from > 0}
      />
    );
  };

  return (
    <Dialog.Root
      open
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          className="dg-print-view dg-force-light"
          initialFocus={printButtonRef}
          finalFocus={returnFocus ?? true}
        >
          {/* The sheet carries its own margins, so the browser adds no header or footer. */}
          <style>{`@page { size: ${paper.widthIn}in ${paper.heightIn}in; margin: 0; }`}</style>

          <div className="dg-print-bar">
            {onBack && (
              <Button onClick={onBack} className="dg-btn dg-btn-secondary">
                Back
              </Button>
            )}
            <div className="dg-print-bar-titles">
              <Dialog.Title className="dg-print-bar-title">Print preview</Dialog.Title>
              <span className="dg-print-bar-detail dg-tabular-nums" role="status">
                {wholeRange}
                {pages && !isEmpty
                  ? ` · ${pages.length} ${pages.length === 1 ? "page" : "pages"}`
                  : ""}
              </span>
            </div>
            <div className="dg-print-bar-actions">
              {onConfigChange && !isEmpty && (
                <SpanTabs
                  aria-label="Font size"
                  items={PRINT_FONT_SIZES.map((size) => ({
                    value: String(size.value),
                    label: size.label,
                  }))}
                  value={String(fontSize)}
                  onChange={(value) => onConfigChange({ ...config, fontSize: Number(value) })}
                />
              )}
              <Button
                ref={printButtonRef}
                onClick={handlePrint}
                disabled={isEmpty}
                className="dg-btn dg-btn-primary"
              >
                Print
              </Button>
              <CloseButton size="lg" onClick={onClose} aria-label="Close print preview" />
            </div>
          </div>

          <div
            ref={setScrollEl}
            className="dg-print-scroll"
            role="region"
            aria-label="Pages"
            tabIndex={0}
            onScroll={(event) => {
              if (pages) scrollTop.current = event.currentTarget.scrollTop;
            }}
          >
            {isEmpty ? (
              <div className="dg-print-empty">
                <p className="dg-print-empty-title">Nothing to print</p>
                <p>Nobody is scheduled in what you chose for {wholeRange}.</p>
              </div>
            ) : (
              pages?.map((items, pageIndex) => {
                const heading = headingOf(items);
                return (
                  <div
                    key={pageIndex}
                    className="dg-print-sheet"
                    style={{
                      width: paperWidthPx * scale,
                      height: paper.heightIn * CSS_PX_PER_IN * scale,
                    }}
                  >
                    <section
                      className="dg-print-page"
                      aria-label={`Page ${pageIndex + 1} of ${pages.length}`}
                      style={{
                        ...PAGE_TEXT,
                        fontSize: `${fontSize}px`,
                        width: `${paper.widthIn}in`,
                        height: `${paper.heightIn}in`,
                        padding: `${PRINT_MARGIN_IN}in`,
                        transform: scale < 1 ? `scale(${scale})` : undefined,
                      }}
                    >
                      <PageHeader
                        orgName={orgName}
                        range={heading.range}
                        notices={heading.notices}
                        printedAt={printedAtLabel}
                        fontSize={fontSize}
                      />
                      <div style={{ flex: 1, minHeight: 0 }}>
                        {items.map((item) =>
                          item.kind === "section"
                            ? renderSection(item.section, item.from, item.to, item.foot)
                            : keyBlocks[item.key],
                        )}
                      </div>
                      <PageFooter page={pageIndex + 1} count={pages.length} />
                    </section>
                  </div>
                );
              })
            )}
            {!pages && !isEmpty && (
              <div
                ref={setMeasureEl}
                aria-hidden="true"
                className="dg-print-measure"
                style={{ ...PAGE_TEXT, fontSize: `${fontSize}px`, width: contentWidth }}
              >
                <PageHeader
                  orgName={orgName}
                  range={wholeRange}
                  notices={everyNotice}
                  printedAt={printedAtLabel}
                  fontSize={fontSize}
                />
                {sections.map((section, index) =>
                  renderSection(index, 0, section.employees.length, true),
                )}
                {keyBlocks}
                <PageFooter page={1} count={1} />
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
