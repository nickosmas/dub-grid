"use client";
import { ChevronLeft, History } from "lucide-react";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pluralLabelNoun, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import { createPortal } from "react-dom";
import {
  parseLocalDateKey,
  summarizeCoverageMatrixRows,
  type CoverageMatrix,
  type CoverageMatrixCell,
  type CoverageMatrixRow,
  type CoverageSuggestion,
} from "@dubgrid/schedule-core";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";
import type { PublishedWindowState } from "@/lib/schedule-logic";
import { Button } from "@/components/Button";
import type { FocusArea } from "@/types";
import { CloseButton } from "@/components/ui/CloseButton";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { SpanTabs } from "@/components/ui/span-tabs";
import CustomSelect from "@/components/CustomSelect";
import type { StaffOption } from "@/components/StaffMultiSelect";
import { EmptyState } from "@/components/EmptyState";
import { useMediaQuery, MOBILE } from "@/hooks";
import {
  CoverageMatrixGrid,
  type CoverageCellRef,
} from "@/components/coverage-check/CoverageMatrixGrid";
import {
  CoverageAppliedList,
  CoverageDayDetail,
  type AppliedCoverageSuggestion,
  type CoverageSuggestionView,
} from "@/components/coverage-check/CoverageSuggestions";
import {
  CoverageCellDetail,
  type CoverageCellFill,
} from "@/components/coverage-check/CoverageCellDetail";
import {
  ScheduleBuildSection,
  type ScheduleBuildState,
  type SkippedWords,
} from "@/components/coverage-check/ScheduleBuildSection";
import {
  comparisonSentence,
  coverageCheckSubtitle,
  formatDateRange,
  type CoverageCheckView,
} from "@/components/coverage-check/coverage-check-text";

interface CoveragePanelProps {
  /** Null in Month view, which computes no coverage. */
  matrix: CoverageMatrix | null;
  publishedDateKeys: ReadonlySet<string>;
  focusAreas: FocusArea[];
  activeFocusArea: number | null;
  publishedWindowState?: PublishedWindowState;
  /** Editors see the draft beside the published schedule; everyone else sees published values. */
  canEditShifts: boolean;
  hasRequirements: boolean;
  todayKey: string;
  focusAreaLabel?: string;
  getCellFill: (focusAreaId: number, cell: CoverageMatrixCell) => CoverageCellFill;
  /** Lines naming the draft changes behind a cell; only asked for when editing. */
  describeCellChanges: (row: CoverageMatrixRow, cell: CoverageMatrixCell) => string[];
  onFillSpot: (focusAreaId: number, cell: CoverageMatrixCell) => void;
  onShowInGrid: (focusAreaId: number, dateKey: string) => void;
  /** Editors only: the engine's suggestions and, per cell (`rowKey|dateKey`), why others were not. */
  suggestions?: {
    items: CoverageSuggestionView[];
    notSuggestedByCell: ReadonlyMap<string, string[]>;
  } | null;
  appliedSuggestions?: AppliedCoverageSuggestion[];
  busySuggestionId?: string | null;
  onApplySuggestion?: (suggestion: CoverageSuggestion) => void;
  onUndoSuggestion?: (appliedId: string) => void;
  /** Applies every draft fix for one date. */
  onApplyAllSuggestions?: (dateKey: string) => void;
  /** Editors only: the Build section's state and actions. */
  build?: {
    state: ScheduleBuildState;
    /** Plans a build of the rows shown. */
    onPreview: (rowKeys: string[]) => void;
    onBuild: () => void;
    onCancel: () => void;
    /** Stops a build being generated. */
    onStop?: () => void;
    /** Done after reading a build's result. */
    onDone?: () => void;
    skippedWords?: SkippedWords;
    allowSixthDay?: boolean;
    onAllowSixthDayChange?: (allow: boolean) => void;
    /** People left out of the next build, and who can be, for the rows shown. */
    excluded?: string[];
    excludeOptions?: (rowKeys: string[]) => StaffOption[];
    onExcludedChange?: (employeeIds: string[]) => void;
  };
  onClose: () => void;
}

/**
 * The coverage a build would leave, while one is planned or waits to be
 * applied: live as it fills, then its result. Null shows the draft.
 */
export function plannedMatrix(
  state: ScheduleBuildState | undefined,
  draft: CoverageMatrix | null,
): CoverageMatrix | null {
  if (!state || !draft) return null;
  const planned =
    state.status === "previewing"
      ? state.progress?.matrix
      : state.status === "ready"
        ? state.preview.matrix
        : state.status === "applying"
          ? (state.checking?.matrix ?? state.preview.matrix)
          : undefined;
  // A plan for other dates (another period, or one loaded wider) is not this grid's.
  return planned && planned.dateKeys.join() === draft.dateKeys.join() ? planned : null;
}

const VIEW_ITEMS: { value: CoverageCheckView; label: string }[] = [
  { value: "all", label: "Whole draft" },
  { value: "changes", label: "Changes since publish" },
];

function Legend({
  view,
  hasPast,
  hasUnpublished,
  hasSuggestions,
}: {
  view: CoverageCheckView;
  hasPast: boolean;
  hasUnpublished: boolean;
  hasSuggestions: boolean;
}) {
  return (
    <div className="dg-cc-legend" aria-label="Legend">
      <span className="dg-cc-legend-item">
        <span className="dg-cc-swatch dg-cc-cell--short" />
        Short
      </span>
      <span className="dg-cc-legend-item">
        <span className="dg-cc-swatch dg-cc-cell--over" />
        Over
      </span>
      <span className="dg-cc-legend-item">
        <span className="dg-cc-swatch dg-cc-swatch--staffed" />
        Staffed
      </span>
      {view === "changes" && (
        <>
          <span className="dg-cc-legend-item">
            <span className="dg-cc-swatch dg-cc-cell--opened" />
            Opened by this draft
          </span>
          <span className="dg-cc-legend-item">
            <span className="dg-cc-swatch dg-cc-cell--closed" />
            Closed by this draft
          </span>
          <span className="dg-cc-legend-item">
            <span className="dg-cc-swatch dg-cc-cell--changed" />
            Other change
          </span>
        </>
      )}
      {hasPast && (
        <span className="dg-cc-legend-item">
          <span className="dg-cc-swatch dg-cc-swatch--past" />
          Already started, not counted
        </span>
      )}
      {hasUnpublished && (
        <span className="dg-cc-legend-item">
          <b className="dg-cc-legend-date dg-tabular-nums">12</b>
          Dashed date: not published yet
        </span>
      )}
      {hasSuggestions && (
        <span className="dg-cc-legend-item">
          <span className="dg-cc-day-dot" />
          Date with suggestions
        </span>
      )}
    </div>
  );
}

export default function CoveragePanel({
  matrix,
  publishedDateKeys,
  focusAreas,
  activeFocusArea,
  publishedWindowState = "published",
  canEditShifts,
  hasRequirements,
  todayKey,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
  getCellFill,
  describeCellChanges,
  onFillSpot,
  onShowInGrid,
  suggestions = null,
  appliedSuggestions = [],
  busySuggestionId = null,
  onApplySuggestion = () => {},
  onUndoSuggestion = () => {},
  onApplyAllSuggestions,
  build,
  onClose,
}: CoveragePanelProps) {
  const isMobile = useMediaQuery(MOBILE);
  const { closing, close } = useSlideoverClose(onClose);
  const isUnpublished = publishedWindowState === "unpublished";
  const isPartial = publishedWindowState === "partial";
  const [filterFocusArea, setFilterFocusArea] = useState<number | "all">(activeFocusArea ?? "all");
  const [prevActiveFocusArea, setPrevActiveFocusArea] = useState(activeFocusArea);
  if (activeFocusArea !== prevActiveFocusArea) {
    setPrevActiveFocusArea(activeFocusArea);
    setFilterFocusArea(activeFocusArea ?? "all");
  }
  const [view, setView] = useState<CoverageCheckView>("all");
  // A cell or a date is selected, never both: a date shows that day's suggestions.
  const [selected, setSelected] = useState<CoverageCellRef | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const dates = useMemo(() => matrix?.dateKeys.map(parseLocalDateKey) ?? [], [matrix]);
  const plan = plannedMatrix(build?.state, matrix);
  const planRows = useMemo(
    () =>
      plan?.rows.filter(
        (row) => filterFocusArea === "all" || row.focusAreaId === filterFocusArea,
      ) ?? null,
    [plan, filterFocusArea],
  );
  const planTotals = useMemo(
    () => (planRows && plan ? summarizeCoverageMatrixRows(planRows, plan.dateKeys) : null),
    [planRows, plan],
  );
  // A plan on screen is read only; what was picked on the draft is let go.
  if (plan && (selected || selectedDateKey)) {
    setSelected(null);
    setSelectedDateKey(null);
  }
  const selectCell = useCallback((cell: CoverageCellRef) => {
    setSelectedDateKey(null);
    setSelected((current) =>
      current?.rowKey === cell.rowKey && current.dateKey === cell.dateKey ? null : cell,
    );
  }, []);
  const selectDate = useCallback((dateKey: string) => {
    setSelected(null);
    setSelectedDateKey((current) => (current === dateKey ? null : dateKey));
  }, []);
  const rows = useMemo(
    () =>
      (matrix?.rows ?? []).filter(
        (row) => filterFocusArea === "all" || row.focusAreaId === filterFocusArea,
      ),
    [matrix, filterFocusArea],
  );
  const totals = useMemo(
    () => summarizeCoverageMatrixRows(rows, matrix?.dateKeys ?? []),
    [rows, matrix],
  );
  // Who a build of the rows shown may leave out; a choice outside them is not shown.
  const excludeOptions = build?.excludeOptions;
  const buildStaff = useMemo(
    () => excludeOptions?.(rows.map((row) => row.rowKey)),
    [excludeOptions, rows],
  );
  const selection = useMemo(() => {
    if (!selected || !matrix) return null;
    const row = rows.find((candidate) => candidate.rowKey === selected.rowKey);
    const index = matrix.dateKeys.indexOf(selected.dateKey);
    const cell = row && index >= 0 ? row.cells[index] : null;
    return row && cell ? { row, cell, date: dates[index] } : null;
  }, [selected, matrix, rows, dates]);
  const detailRef = useRef<HTMLDivElement>(null);
  // Keyed on the pick, not the cell, so a live update never scrolls the panel.
  useEffect(() => {
    if (selected || selectedDateKey) {
      detailRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
  }, [selected, selectedDateKey]);
  const suggestionItems = useMemo(() => {
    if (!suggestions) return [];
    const rowKeys = new Set(rows.map((row) => row.rowKey));
    return suggestions.items.filter((view) =>
      view.suggestion.targets.some((target) => rowKeys.has(target.rowKey)),
    );
  }, [suggestions, rows]);
  // A pattern is advice, not a fix, so it never marks a date.
  const suggestionDateKeys = useMemo(() => {
    const rowKeys = new Set(rows.map((row) => row.rowKey));
    const keys = new Set<string>();
    for (const view of suggestionItems) {
      if (view.suggestion.kind === "pattern") continue;
      for (const target of view.suggestion.targets) {
        if (rowKeys.has(target.rowKey)) keys.add(target.dateKey);
      }
    }
    return keys;
  }, [suggestionItems, rows]);
  const dayItems = useMemo(
    () =>
      selectedDateKey
        ? suggestionItems.filter((view) =>
            view.suggestion.targets.some((target) => target.dateKey === selectedDateKey),
          )
        : [],
    [suggestionItems, selectedDateKey],
  );
  const selectedDateIndex = selectedDateKey
    ? (matrix?.dateKeys.indexOf(selectedDateKey) ?? -1)
    : -1;
  const offersSuggestions = canEditShifts && suggestions != null;
  const suggestionHint =
    suggestionDateKeys.size > 0
      ? `${suggestionDateKeys.size === 1 ? "1 day has" : `${suggestionDateKeys.size} days have`} suggestions. Select a date to see them.`
      : totals.short > 0
        ? "No fixes found. Select a short cell to see why."
        : null;
  const hasPast = rows.some((row) => row.cells.some((cell) => cell?.past));
  const areaName =
    filterFocusArea === "all"
      ? null
      : (focusAreas.find((area) => area.id === filterFocusArea)?.name ?? null);

  // Staff who cannot edit only ever see published dates, so their window is
  // never compared and an unpublished window has nothing to show them.
  const hidesForViewer = !canEditShifts && isUnpublished;
  const comparable = canEditShifts && !isUnpublished && matrix !== null;
  const activeView: CoverageCheckView = comparable ? view : "all";
  const showsMatrix = matrix !== null && hasRequirements && !hidesForViewer;

  // An empty state below says why there's nothing to show, so the header stays quiet.
  const subtitle =
    !matrix || !hasRequirements || hidesForViewer
      ? null
      : coverageCheckSubtitle({
          totals,
          publishedOnly: !canEditShifts && isPartial,
          areaName,
        });

  return createPortal(
    <>
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={close} />
      <div
        className={`dg-panel${showsMatrix ? " dg-panel--cols-2" : ""}${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Schedule Builder"
      >
        <div
          style={{
            padding: isMobile ? "16px 16px 8px" : "20px 20px 12px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexShrink: 0,
            background: "var(--dg-color-surface)",
          }}
        >
          {isMobile && (
            <Button
              onClick={close}
              aria-label="Back"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 36,
                height: 36,
                background: "transparent",
                border: "none",
                borderRadius: "var(--dg-radius-md)",
                cursor: "pointer",
                padding: 0,
                flexShrink: 0,
              }}
            >
              <ChevronLeft size={20} color="var(--dg-color-text-primary)" />
            </Button>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dg-overlay-title">Schedule Builder</div>
            {subtitle ? (
              <div className="dg-overlay-subtitle dg-tabular-nums">{subtitle}</div>
            ) : null}
          </div>
          {!isMobile && (
            <CloseButton size="lg" onClick={close} aria-label="Close Schedule Builder" />
          )}
        </div>

        {showsMatrix && (
          <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--dg-color-border)] px-4 py-3 md:px-5">
            {comparable && (
              <div className="dg-cc-note dg-tabular-nums">
                <History
                  size={16}
                  aria-hidden
                  className="mt-px shrink-0 text-[var(--dg-color-brand)]"
                />
                <span>{comparisonSentence(totals, isPartial)}</span>
              </div>
            )}
            {canEditShifts && isUnpublished && (
              <div className="dg-cc-note">
                Nothing in this period is published yet, so there&apos;s nothing to compare. These
                counts come from the draft.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {comparable && (
                <SpanTabs
                  aria-label="Schedule Builder view"
                  items={VIEW_ITEMS}
                  value={activeView}
                  onChange={setView}
                />
              )}
              <CustomSelect
                style={{ flex: "1 1 180px" }}
                value={filterFocusArea === "all" ? "all" : String(filterFocusArea)}
                options={[
                  { value: "all", label: `All ${pluralLabelNoun(focusAreaLabel)}` },
                  ...focusAreas.map((fa) => ({ value: String(fa.id), label: fa.name })),
                ]}
                onChange={(val) => {
                  setFilterFocusArea(val === "all" ? "all" : Number(val));
                  build?.onCancel();
                }}
                fontSize="var(--dg-fs-caption)"
              />
            </div>
          </div>
        )}

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: isMobile ? "16px" : "16px 20px",
          }}
        >
          {!matrix ? (
            <EmptyState
              size="compact"
              style={{ minHeight: 260 }}
              title="Switch to 1 Week or 2 Weeks"
              description="Schedule Builder doesn't work in Month view."
            />
          ) : !hasRequirements ? (
            <EmptyState
              size="compact"
              style={{ minHeight: 260 }}
              title="No coverage requirements"
              description="Set them in Settings > Coverage."
            />
          ) : hidesForViewer ? (
            <EmptyState
              size="compact"
              style={{ minHeight: 260 }}
              title="Not published yet"
              description="You'll see coverage once this period is published."
            />
          ) : (
            <div className="flex flex-col gap-3">
              {!canEditShifts && isPartial && (
                <div className="dg-cc-note">Showing published dates only.</div>
              )}
              {rows.length === 0 ? (
                <EmptyState
                  size="compact"
                  title={
                    areaName
                      ? `No coverage requirements for ${areaName}`
                      : "No coverage requirements for these dates"
                  }
                />
              ) : (
                <>
                  {offersSuggestions && (
                    <>
                      <CoverageAppliedList
                        applied={appliedSuggestions}
                        busy={busySuggestionId != null}
                        onUndo={onUndoSuggestion}
                      />
                      {build && (
                        <ScheduleBuildSection
                          scope={`${areaName ?? `All ${pluralLabelNoun(focusAreaLabel)}`}, ${formatDateRange(dates)}`}
                          state={build.state}
                          busy={busySuggestionId != null}
                          onPreview={() => build.onPreview(rows.map((row) => row.rowKey))}
                          onBuild={build.onBuild}
                          onCancel={build.onCancel}
                          onStop={build.onStop}
                          onDone={build.onDone}
                          skippedWords={build.skippedWords}
                          allowSixthDay={build.allowSixthDay}
                          onAllowSixthDayChange={build.onAllowSixthDayChange}
                          excluded={build.excluded?.filter((id) =>
                            buildStaff?.some((option) => option.id === id),
                          )}
                          excludeOptions={buildStaff}
                          onExcludedChange={build.onExcludedChange}
                          onSelectCell={(rowKey, dateKey) => {
                            setSelectedDateKey(null);
                            setSelected({ rowKey, dateKey });
                          }}
                        />
                      )}
                      {!plan && !selected && !selectedDateKey && suggestionHint && (
                        <p className="dg-cc-detail-line dg-cc-detail-line--muted dg-tabular-nums">
                          {suggestionHint}
                        </p>
                      )}
                    </>
                  )}
                  {plan && (
                    <p className="dg-cc-detail-line dg-cc-detail-line--muted" role="note">
                      {build?.state.status === "previewing"
                        ? "Filling in as Auto-build plans. Nothing changes until you apply it."
                        : "Shown as Auto-build leaves the draft."}
                    </p>
                  )}
                  <CoverageMatrixGrid
                    dates={dates}
                    dateKeys={matrix.dateKeys}
                    rows={planRows ?? rows}
                    staffShortByDate={(planTotals ?? totals).staffShortByDate}
                    publishedDateKeys={publishedDateKeys}
                    showUnpublishedMarks={canEditShifts && isPartial}
                    view={plan ? "all" : activeView}
                    todayKey={todayKey}
                    selected={selected}
                    onSelect={selectCell}
                    selectedDateKey={selectedDateKey}
                    onSelectDate={offersSuggestions ? selectDate : undefined}
                    suggestionDateKeys={offersSuggestions && !plan ? suggestionDateKeys : undefined}
                    preview={plan != null}
                  />
                  <Legend
                    view={plan ? "all" : activeView}
                    hasPast={hasPast}
                    hasUnpublished={canEditShifts && isPartial}
                    hasSuggestions={!plan && offersSuggestions && suggestionDateKeys.size > 0}
                  />
                  {selectedDateKey && selectedDateIndex >= 0 && (
                    <div ref={detailRef}>
                      <CoverageDayDetail
                        date={dates[selectedDateIndex]}
                        staffShort={totals.staffShortByDate[selectedDateKey] ?? 0}
                        items={dayItems}
                        busy={busySuggestionId != null}
                        onApply={onApplySuggestion}
                        onApplyAll={
                          onApplyAllSuggestions
                            ? () => onApplyAllSuggestions(selectedDateKey)
                            : undefined
                        }
                      />
                    </div>
                  )}
                  {selection && (
                    <div ref={detailRef}>
                      <CoverageCellDetail
                        row={selection.row}
                        cell={selection.cell}
                        date={selection.date}
                        canEditShifts={canEditShifts}
                        fill={getCellFill(selection.row.focusAreaId, selection.cell)}
                        changes={
                          canEditShifts ? describeCellChanges(selection.row, selection.cell) : []
                        }
                        ways={suggestionItems.filter((view) =>
                          view.suggestion.targets.some(
                            (target) =>
                              target.rowKey === selection.row.rowKey &&
                              target.dateKey === selection.cell.dateKey,
                          ),
                        )}
                        notSuggested={
                          suggestions?.notSuggestedByCell.get(
                            `${selection.row.rowKey}|${selection.cell.dateKey}`,
                          ) ?? []
                        }
                        busy={busySuggestionId != null}
                        onApply={onApplySuggestion}
                        onFillSpot={() => onFillSpot(selection.row.focusAreaId, selection.cell)}
                        onShowInGrid={() =>
                          onShowInGrid(selection.row.focusAreaId, selection.cell.dateKey)
                        }
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        <ScrollOverflowCue />
      </div>
    </>,
    document.body,
  );
}
