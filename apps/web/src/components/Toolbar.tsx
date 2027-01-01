"use client";

import {
  useMemo,
  useState,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  Fragment,
} from "react";
import {
  ArrowUpDown,
  CalendarCheck,
  Loader,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Printer,
  Repeat,
  Import as ImportIcon,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { CloseButton } from "@/components/ui/CloseButton";
import {
  SEARCH_CLEAR_PADDING,
  SearchClearButton,
  clearSearchOnEscape,
} from "@/components/ui/search-clear";
import { Button } from "@/components/Button";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { Menu, MenuContent, MenuItem } from "@/components/ui/menu";
import { addDays, formatDate } from "@/lib/utils";
import { FocusArea } from "@/types";
import { useMediaQuery, MOBILE, TABLET, COMPACT_TOOLBAR, ROOMY_TOOLBAR } from "@/hooks";
import CustomSelect from "@/components/CustomSelect";
import ScrollableTabs from "@/components/ScrollableTabs";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

const SORT_OPTIONS = [
  { value: "seniority" as const, label: "Seniority" },
  { value: "name" as const, label: "Alphabetical" },
];

const SPAN_OPTIONS = [
  { value: "1" as const, label: "1 Week" },
  { value: "2" as const, label: "2 Weeks" },
  { value: "month" as const, label: "Month" },
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface ToolbarProps {
  weekStart: Date;
  spanWeeks: 1 | 2 | "month";
  activeFocusArea: number | null;
  staffSearch: string;
  sortBy: "seniority" | "name";
  focusAreas: FocusArea[];
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSpanChange: (n: 1 | 2 | "month" | "day") => void;
  /** Offer Day in the view picker (item 64a); not at phone width. */
  showDayOption?: boolean;
  /** The day on show while Day is chosen. */
  dayViewDate?: Date | null;
  onFocusAreaChange: (id: number | null) => void;
  onStaffSearchChange: (q: string) => void;
  onSortByChange: (sortBy: "seniority" | "name") => void;
  canApplyRecurringSchedule?: boolean;
  // Returns a promise so MenuItem can hand it to the shared latch: these open a
  // confirm dialog only after a fetch, so the spinner has to cover that wait.
  onApplyRecurring?: () => unknown;
  isApplyingRecurring?: boolean;
  canImportPrevious?: boolean;
  onImportPrevious?: () => unknown;
  isImportingPrevious?: boolean;
  /** Opens the print choices; focus comes back to the button given. */
  onPrintOpen?: (trigger: HTMLElement | null) => void;
  onExportCSV?: () => void;
  /** Switched off by DubGrid: the button stays and says why. */
  printingOff?: boolean;
  csvExportOff?: boolean;
  presenceSlot?: React.ReactNode;
  /** Badge count for shift requests: every active request for approvers, otherwise the ones awaiting my answer. */
  requestsBadgeCount?: number;
  /** Toggle the shift requests board panel. */
  onRequestsToggle?: () => void;
  /** Toggle the coverage panel. */
  onCoverageToggle?: () => void;
  /** An Auto-build still working, or waiting to be reviewed, while the panel is closed. */
  builderStatus?: BuilderStatus | null;
  /** Hide the 2-week option (auto-downgraded on narrow screens). */
  hideTwoWeek?: boolean;
  /** Open the publish history panel. */
  onPublishHistory?: () => void;
  /** Start or stop bulk delete mode for visible schedule entries. */
  onBulkDeleteToggle?: () => void;
  isBulkDeleteMode?: boolean;
  /** When false, hides filters/search/tools (no org data to operate on). */
  hasData?: boolean;
  /** When false, disables schedule-grid actions that need visible rows. */
  hasVisibleGridRows?: boolean;
  /** When false, disables actions that need visible schedule entries. */
  hasVisibleScheduleEntries?: boolean;
  /** Whether the period on screen has anything to print, where the grid's rows don't say. */
  hasPrintableSchedule?: boolean;
  /** When false, disables the bulk-delete entry point while still allowing exit. */
  hasRemovableVisibleEntries?: boolean;
  /** Every day on screen is before today, so nothing can fill or clear it. */
  periodPassed?: boolean;
}

/* ── Clear search button ── */
function ClearSearchButton({ onClick }: { onClick: () => void }) {
  return (
    <Hint content={hint("Clear search")} side="bottom">
      <SearchClearButton onClear={onClick} />
    </Hint>
  );
}

/* ── Sort Menu Button ── */
function SortMenuButton({
  sortBy,
  onSortByChange,
  iconOnly = false,
  fill = false,
}: {
  sortBy: "seniority" | "name";
  onSortByChange: (sortBy: "seniority" | "name") => void;
  /** The desktop toolbar shows the icon alone, so it fits one row. */
  iconOnly?: boolean;
  /** A row of its own on a phone, across the full width. */
  fill?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Hint content={hint("Sort staff")} disabled={!iconOnly} side="bottom">
        <Button
          ref={triggerRef}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={iconOnly ? "Sort staff" : undefined}
          data-toolbar-sort=""
          className={`dg-btn dg-btn-secondary${open ? " dg-btn-toggled" : ""}`}
          style={{
            height: "var(--dg-toolbar-h)",
            padding: iconOnly ? 0 : "0 12px",
            width: iconOnly ? "var(--dg-toolbar-h)" : undefined,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            borderRadius: "var(--dg-btn-radius)",
            flex: fill ? "1 1 100%" : "0 0 auto",
          }}
        >
          <ArrowUpDown size={13} aria-hidden />
          {iconOnly ? null : "Sort staff"}
        </Button>
      </Hint>
      {open && (
        <Menu
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setOpen(false);
          }}
        >
          <MenuContent
            anchor={triggerRef}
            side="bottom"
            align="start"
            sideOffset={6}
            positionMethod="fixed"
            collisionPadding={8}
            collisionAvoidance={{
              side: "flip",
              align: "shift",
              fallbackAxisSide: "none",
            }}
            finalFocus={triggerRef}
            style={{ minWidth: 160 }}
          >
            {SORT_OPTIONS.map((option) => (
              <MenuItem
                key={option.value}
                onClick={() => {
                  onSortByChange(option.value);
                  setOpen(false);
                }}
              >
                <span style={{ flex: 1 }}>{option.label}</span>
                {sortBy === option.value && <Check size={14} />}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </>
  );
}

// The options modal is its own chunk; fetching it on the way to a click
// usually means it opens from cache.
const warmPrintOptions = () => void import("@/components/PrintOptionsModal");

/** Print on the toolbar, for someone whose More tools menu would hold nothing else. */
function PrintButton({
  onClick,
  disabledReason,
  fill = false,
  compact = false,
}: {
  onClick: (trigger: HTMLElement) => void;
  disabledReason: string | null;
  /** Share a phone row equally with Shift requests. */
  fill?: boolean;
  /** Icon only, on a narrower desktop window. */
  compact?: boolean;
}) {
  const content = disabledReason ?? (compact ? "Print the schedule" : null);
  const button = (
    <Button
      onClick={(event) => onClick(event.currentTarget)}
      disabled={disabledReason != null}
      onPointerEnter={warmPrintOptions}
      onFocus={warmPrintOptions}
      aria-label={compact ? "Print" : undefined}
      className="dg-btn dg-btn-secondary"
      style={{
        borderRadius: "var(--dg-btn-radius)",
        height: "var(--dg-toolbar-h)",
        padding: "0 12px",
        flex: fill ? "1 1 calc(50% - 4px)" : "0 0 auto",
        minWidth: 0,
        gap: 8,
      }}
    >
      <Printer aria-hidden size={14} strokeWidth={2.25} />
      {compact ? null : "Print"}
    </Button>
  );
  return content ? (
    <Hint content={hint(content)} side="bottom">
      {button}
    </Hint>
  ) : (
    button
  );
}

/* ── Tools Dropdown Menu ── */
function ToolsIcon() {
  return (
    <svg
      aria-hidden
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </svg>
  );
}

/**
 * Opens the shift request board. Its count is always shown, 0 included, so
 * "nothing waiting on you" reads as plainly as a number that is.
 */
/** Auto-build working (`percent` null before it has a count) or ready to review. */
export type BuilderStatus = { percent: number | null } | "ready";

/** "Schedule Builder", or "Auto-build 34%" while a build works with the panel closed. */
export function builderButtonLabel(status: BuilderStatus | null): string {
  if (!status || status === "ready") return "Schedule Builder";
  return status.percent == null ? "Auto-build" : `Auto-build ${Math.round(status.percent)}%`;
}

export function builderButtonName(status: BuilderStatus | null): string {
  if (!status) return "Schedule Builder";
  if (status === "ready") return "Schedule Builder, Auto-build ready to review";
  return status.percent == null
    ? "Schedule Builder, Auto-build working"
    : `Schedule Builder, Auto-build ${Math.round(status.percent)}% done`;
}

/** The Builder button's hint, which says so when a build is working or ready. */
export function builderButtonHint(status: BuilderStatus | null): string {
  if (status === "ready") return "Auto-build is ready to review";
  if (status) return "Auto-build is working on the draft";
  return "Auto-build the draft and check staffing against coverage requirements";
}

export interface ToolsAvailability {
  hasGridRows: boolean;
  hasScheduleEntries: boolean;
  /** Given where the grid's rows don't say: a month, and a period hidden from staff. */
  hasPrintableSchedule?: boolean;
  hasBulkDeleteEntries: boolean;
  periodPassed: boolean;
  isBulkDeleteMode: boolean;
  /** What DubGrid has switched off for now. */
  printingOff?: boolean;
  csvExportOff?: boolean;
}

/** Why each schedule tool can't be used right now, or null where it can. */
export function toolsDisabledReasons({
  hasGridRows,
  hasScheduleEntries,
  hasPrintableSchedule,
  hasBulkDeleteEntries,
  periodPassed,
  isBulkDeleteMode,
  printingOff = false,
  csvExportOff = false,
}: ToolsAvailability) {
  const noStaff = hasGridRows ? null : "Nobody is shown for this period";
  return {
    print: printingOff
      ? OUTAGE_REASONS.print
      : (hasPrintableSchedule ?? hasScheduleEntries)
        ? null
        : ((hasPrintableSchedule === undefined ? noStaff : null) ?? "Nothing scheduled to print"),
    exportCsv: csvExportOff
      ? OUTAGE_REASONS.export
      : (noStaff ?? (hasScheduleEntries ? null : "Nothing scheduled to export")),
    bulkDelete: isBulkDeleteMode
      ? null
      : periodPassed
        ? "This period has passed"
        : hasBulkDeleteEntries
          ? null
          : "Nothing to remove in this period",
    fill: noStaff ?? (periodPassed ? "This period has passed" : null),
  };
}

export type ToolsDisabledReasons = ReturnType<typeof toolsDisabledReasons>;

function ShiftRequestsButton({
  count,
  onClick,
  fill = false,
  compact = false,
}: {
  count: number;
  onClick: () => void;
  /** Share a phone row equally with Tools. */
  fill?: boolean;
  /** Icon and count only, on a narrower desktop window. */
  compact?: boolean;
}) {
  return (
    <Hint content={hint("Review pickup, swap and call-off requests")} side="bottom">
      <Button
        onClick={onClick}
        className="dg-btn dg-btn-secondary"
        data-shift-requests-button=""
        data-tour="schedule-requests"
        aria-label={compact ? `Shift requests, ${count} waiting` : undefined}
        style={{
          borderRadius: "var(--dg-btn-radius)",
          height: "var(--dg-toolbar-h)",
          padding: "0 12px",
          flex: fill ? "1 1 calc(50% - 4px)" : "0 0 auto",
          minWidth: 0,
          gap: 8,
        }}
      >
        <Repeat aria-hidden size={14} strokeWidth={2.25} />
        {compact ? null : "Shift requests"}
        <NumericBadge count={count} size="sm" tone={count > 0 ? "danger" : "neutral"} showZero />
      </Button>
    </Hint>
  );
}

function ToolsMenu({
  triggerRef,
  onClose,
  onPrintOpen,
  onExportCSV,
  canApplyRecurringSchedule,
  onApplyRecurring,
  isApplyingRecurring,
  canImportPrevious,
  onImportPrevious,
  isImportingPrevious,
  onPublishHistory,
  onBulkDeleteToggle,
  isBulkDeleteMode,
  reasons,
}: {
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onPrintOpen?: (trigger: HTMLElement | null) => void;
  onExportCSV?: () => void;
  canApplyRecurringSchedule?: boolean;
  // Returns a promise so MenuItem can hand it to the shared latch: these open a
  // confirm dialog only after a fetch, so the spinner has to cover that wait.
  onApplyRecurring?: () => unknown;
  isApplyingRecurring?: boolean;
  canImportPrevious?: boolean;
  onImportPrevious?: () => unknown;
  isImportingPrevious?: boolean;
  onPublishHistory?: () => void;
  onBulkDeleteToggle?: () => void;
  isBulkDeleteMode?: boolean;
  /** Why a tool is disabled, shown as its hint. */
  reasons: ToolsDisabledReasons;
}) {
  // Opening this menu is the earliest signal that a print is coming, and the
  // options modal is a separate chunk. Warming it here usually means the click
  // opens it from cache rather than paying a download the user has to wait
  // through. `dynamic` resolves the same specifier, so it reuses this fetch.
  useEffect(() => {
    if (!onPrintOpen) return;
    void import("@/components/PrintOptionsModal");
  }, [onPrintOpen]);

  return (
    <Menu
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <MenuContent
        anchor={triggerRef}
        side="bottom"
        align="end"
        sideOffset={6}
        positionMethod="fixed"
        collisionPadding={8}
        collisionAvoidance={{
          side: "flip",
          align: "shift",
          fallbackAxisSide: "none",
        }}
        finalFocus={triggerRef}
        style={{ minWidth: 200 }}
      >
        {/* Print */}
        {onPrintOpen && (
          <MaybeHint content={reasons.print} side="left">
            <MenuItem
              disabled={reasons.print != null}
              onClick={() => {
                onPrintOpen(triggerRef.current);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              Print
            </MenuItem>
          </MaybeHint>
        )}

        {/* Export CSV */}
        {onExportCSV && (
          <MaybeHint content={reasons.exportCsv} side="left">
            <MenuItem
              disabled={reasons.exportCsv != null}
              onClick={() => {
                onExportCSV();
              }}
            >
              <Upload size={14} />
              Export CSV
            </MenuItem>
          </MaybeHint>
        )}

        {/* Publish History */}
        {onPublishHistory && (
          <MenuItem
            onClick={() => {
              onPublishHistory();
            }}
          >
            <Clock size={14} strokeWidth={2.5} />
            Publish History
          </MenuItem>
        )}

        {onBulkDeleteToggle && (
          <>
            <div className="dg-menu-divider" />
            <MaybeHint content={reasons.bulkDelete} side="left">
              <MenuItem
                className={isBulkDeleteMode ? undefined : "dg-menu-item--danger"}
                disabled={reasons.bulkDelete != null}
                onClick={() => {
                  onBulkDeleteToggle();
                }}
              >
                <Trash2 size={14} />
                {isBulkDeleteMode ? "Exit Bulk Delete" : "Bulk Delete"}
              </MenuItem>
            </MaybeHint>
          </>
        )}

        {/* Fill from Recurring Schedules */}
        {canApplyRecurringSchedule && onApplyRecurring && (
          <Hint
            content={hint(reasons.fill ?? "Fill empty slots from each person's recurring schedule")}
            side="left"
          >
            <MenuItem
              data-tour="toolbar-autofill"
              disabled={reasons.fill != null || isApplyingRecurring}
              onClick={() => onApplyRecurring()}
            >
              <ButtonLoading
                loading={Boolean(isApplyingRecurring)}
                spinnerSize={14}
                icon={
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                    <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" />
                  </svg>
                }
              >
                Fill from Recurring Schedules
              </ButtonLoading>
            </MenuItem>
          </Hint>
        )}

        {/* Import Previous Schedule */}
        {canImportPrevious && onImportPrevious && (
          <MaybeHint content={reasons.fill} side="left">
            <MenuItem
              data-tour="toolbar-import"
              disabled={reasons.fill != null || isImportingPrevious}
              onClick={() => onImportPrevious()}
            >
              <ButtonLoading
                loading={Boolean(isImportingPrevious)}
                spinnerSize={14}
                icon={<ImportIcon size={14} />}
              >
                Import Previous Schedule
              </ButtonLoading>
            </MenuItem>
          </MaybeHint>
        )}
      </MenuContent>
    </Menu>
  );
}

export default function Toolbar({
  weekStart,
  spanWeeks,
  activeFocusArea,
  staffSearch,
  sortBy,
  focusAreas,
  onPrev,
  onNext,
  onToday,
  onSpanChange,
  onFocusAreaChange,
  onStaffSearchChange,
  onSortByChange,
  canApplyRecurringSchedule,
  onApplyRecurring,
  isApplyingRecurring,
  canImportPrevious,
  onImportPrevious,
  isImportingPrevious,
  onPrintOpen,
  onExportCSV,
  printingOff,
  csvExportOff,
  presenceSlot,
  requestsBadgeCount = 0,
  onRequestsToggle,
  onCoverageToggle,
  builderStatus = null,
  hideTwoWeek,
  showDayOption = false,
  dayViewDate = null,
  onPublishHistory,
  onBulkDeleteToggle,
  isBulkDeleteMode,
  hasData = true,
  hasVisibleGridRows,
  hasVisibleScheduleEntries,
  hasPrintableSchedule,
  hasRemovableVisibleEntries,
  periodPassed = false,
}: ToolbarProps) {
  const isMobile = useMediaQuery(MOBILE);
  const isTablet = useMediaQuery(TABLET);
  const isCompact = useMediaQuery(COMPACT_TOOLBAR);

  // A wide desktop shows Sort staff and the search field in full; anything
  // tighter shows both as icon buttons, the field opening in place of its button.
  const roomyToolbar = useMediaQuery(ROOMY_TOOLBAR) && !isTablet;
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);
  const closeSearch = useCallback(() => {
    returnFocusRef.current = true;
    setSearchOpen(false);
    onStaffSearchChange("");
  }, [onStaffSearchChange]);
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);
  // An open search field takes the room the buttons' labels would.
  const searchingInline = searchOpen && !roomyToolbar;
  const actionsCompact = isCompact || searchingInline;

  // Two rows whenever the zones don't fit on one: the dates and actions on top,
  // the focus areas with sort and search below. Without it a width between the
  // tablet layout and one full row left the actions alone on a second row.
  // Measured before paint, and re-tried only once the toolbar is wider than
  // where it last stacked or what it holds changed size, so it never flips back
  // and forth.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const navZoneRef = useRef<HTMLDivElement>(null);
  const filterZoneRef = useRef<HTMLDivElement>(null);
  const actionsZoneRef = useRef<HTMLDivElement>(null);
  const [wrapStacked, setWrapStacked] = useState(false);
  const stackedAtWidthRef = useRef(0);
  const stackedContentRef = useRef<string | null>(null);
  const measuredRef = useRef(false);
  const stackedLayout = isTablet || wrapStacked;
  const tabsGrow = !stackedLayout && !searchingInline;
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar || isTablet) return;
    const check = () => {
      const nav = navZoneRef.current;
      if (!nav) return;
      const width = toolbar.clientWidth;
      if (wrapStacked) {
        const content = [nav, actionsZoneRef.current, filterZoneRef.current?.firstElementChild]
          .map((zone) =>
            [...(zone?.children ?? [])].reduce(
              (sum, el) => sum + (el as HTMLElement).offsetWidth,
              0,
            ),
          )
          .join("/");
        const contentChanged =
          stackedContentRef.current !== null && stackedContentRef.current !== content;
        stackedContentRef.current = content;
        if (contentChanged || width > stackedAtWidthRef.current + 8) setWrapStacked(false);
        return;
      }
      const wrapped = [filterZoneRef.current, actionsZoneRef.current].some(
        (zone) => zone != null && zone.offsetTop > nav.offsetTop + 4,
      );
      if (wrapped && !measuredRef.current) {
        // The tabs and the width queries set their own size as they mount, a
        // render after this one. Judging the row before that stacked it for a
        // moment on every visit. A microtask still runs before the paint.
        measuredRef.current = true;
        queueMicrotask(check);
        return;
      }
      measuredRef.current = true;
      if (wrapped) {
        stackedAtWidthRef.current = width;
        stackedContentRef.current = null;
        setWrapStacked(true);
      }
    };
    check();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(toolbar);
    return () => observer?.disconnect();
  });
  // The fonts load late, so a stacked layout gets another try at one row once
  // they have, and once the page has settled. Each try is measured before
  // paint, so a row that still doesn't fit never shows.
  useEffect(() => {
    let cancelled = false;
    const retry = () => {
      if (!cancelled) setWrapStacked(false);
    };
    const timer = window.setTimeout(retry, 800);
    void document.fonts?.ready.then(() => window.setTimeout(retry, 0));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (searchOpen || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    searchButtonRef.current?.focus();
  }, [searchOpen]);
  const hasGridRows = hasVisibleGridRows ?? hasData;
  const hasScheduleEntries = hasGridRows && (hasVisibleScheduleEntries ?? hasGridRows);
  const hasBulkDeleteEntries = hasRemovableVisibleEntries ?? hasScheduleEntries;
  const reasons = toolsDisabledReasons({
    hasGridRows,
    hasScheduleEntries,
    hasPrintableSchedule,
    hasBulkDeleteEntries,
    periodPassed,
    isBulkDeleteMode: Boolean(isBulkDeleteMode),
    printingOff,
    csvExportOff,
  });

  // `hideTwoWeek` already covers every width a phone can be, and the page
  // resolves the span to match. Filtering on `isMobile` separately once left
  // the select with a value that wasn't in its own option list, so it rendered
  // as "—".
  const spanOptions = useMemo(() => {
    const options: Array<{ value: "day" | "1" | "2" | "month"; label: string }> = hideTwoWeek
      ? SPAN_OPTIONS.filter((o) => o.value !== "2")
      : [...SPAN_OPTIONS];
    return showDayOption ? [{ value: "day" as const, label: "Day" }, ...options] : options;
  }, [hideTwoWeek, showDayOption]);
  const spanValue = dayViewDate ? "day" : String(spanWeeks);
  const handleSpanSelect = (val: string) =>
    onSpanChange(val === "day" ? "day" : val === "month" ? "month" : (Number(val) as 1 | 2));
  const prevLabel = dayViewDate ? "Go to previous day" : "Go to previous period";
  const nextLabel = dayViewDate ? "Go to next day" : "Go to next period";

  const weekLabel = useMemo(() => {
    if (dayViewDate) {
      return dayViewDate.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      });
    }
    if (spanWeeks === "month") {
      return `${MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getFullYear()}`;
    }
    return spanWeeks === 2
      ? `${formatDate(weekStart)} - ${formatDate(addDays(weekStart, 13))}`
      : `${formatDate(weekStart)} - ${formatDate(addDays(weekStart, 6))}`;
  }, [weekStart, spanWeeks, dayViewDate]);

  const focusAreaOptions: { id: number | null; name: string }[] = [
    { id: null, name: "All" },
    ...focusAreas.map((fa) => ({ id: fa.id, name: fa.name })),
  ];

  // Someone who can't edit shifts would find only Print in More tools, so
  // Print sits on the toolbar instead (Shift requests always does).
  const hasEditorTools = Boolean(
    onExportCSV ||
    onPublishHistory ||
    onBulkDeleteToggle ||
    (canApplyRecurringSchedule && onApplyRecurring) ||
    (canImportPrevious && onImportPrevious),
  );
  const renderPrintButton = (fill: boolean, compact = false) =>
    hasEditorTools || !onPrintOpen ? null : (
      <PrintButton
        onClick={onPrintOpen}
        disabledReason={reasons.print}
        fill={fill}
        compact={compact}
      />
    );

  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsBtnRef = useRef<HTMLButtonElement>(null);
  const toggleTools = useCallback(() => setToolsOpen((p) => !p), []);
  const closeTools = useCallback(() => setToolsOpen(false), []);

  /* ── Mobile Toolbar ─────────────────────────────────────── */
  if (isMobile) {
    return (
      // Its own key: reusing the desktop toolbar's nodes leaves their old gap
      // longhands cleared, and the wrapped rows lose their spacing.
      <div
        key="mobile"
        className="dg-toolbar-type dg-field-raised"
        style={{ display: "flex", flexDirection: "column", gap: 8, paddingBottom: 8 }}
      >
        {/* Row 1: Time navigation — where in time */}
        <div
          data-tour="schedule-period"
          style={{
            display: "grid",
            gridTemplateColumns: "var(--dg-toolbar-h) minmax(0, 1fr) var(--dg-toolbar-h)",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Hint content={hint(prevLabel)} side="bottom">
            <Button
              onClick={onPrev}
              className="dg-btn dg-btn-secondary"
              style={{
                width: "var(--dg-toolbar-h)",
                height: "var(--dg-toolbar-h)",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "var(--dg-btn-radius)",
                flexShrink: 0,
              }}
              aria-label={prevLabel}
            >
              <ChevronLeft size={16} strokeWidth={2.5} />
            </Button>
          </Hint>
          <span
            style={{
              color: "var(--dg-color-text-secondary)",
              minWidth: 0,
              overflowX: "clip",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              textAlign: "center",
              userSelect: "none",
            }}
          >
            {weekLabel}
          </span>
          <Hint content={hint(nextLabel)} side="bottom">
            <Button
              data-tour="schedule-next"
              onClick={onNext}
              className="dg-btn dg-btn-secondary"
              style={{
                width: "var(--dg-toolbar-h)",
                height: "var(--dg-toolbar-h)",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "var(--dg-btn-radius)",
                flexShrink: 0,
              }}
              aria-label={nextLabel}
            >
              <ChevronRight size={16} strokeWidth={2.5} />
            </Button>
          </Hint>
        </div>

        {/* Row 2: View controls — how to view */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <CustomSelect
            className="dg-view-picker"
            value={spanValue}
            options={spanOptions}
            onChange={handleSpanSelect}
            fontSize="var(--dg-fs-navigation-item)"
            fontWeight="var(--dg-type-control-weight)"
            activeFontWeight="var(--dg-type-control-weight)"
            letterSpacing="normal"
            // The span and Today share their row in equal halves; Sort staff
            // takes the next row whole (two above, one across, as for any
            // three peer actions).
            style={{ flex: "1 1 calc(50% - 4px)", minWidth: 0 }}
            centerLabel
          />
          <Button
            onClick={onToday}
            className="dg-btn dg-btn-secondary"
            style={{
              height: "var(--dg-toolbar-h)",
              padding: "0 14px",
              borderRadius: "var(--dg-btn-radius)",
              // An explicit half, not a zero basis: a zero basis still counts
              // Today's padding, which left it wider than the span beside it.
              flex: "1 1 calc(50% - 4px)",
              minWidth: 0,
            }}
          >
            Today
          </Button>
          {hasData && <SortMenuButton sortBy={sortBy} onSortByChange={onSortByChange} fill />}
          {hasData && (
            // Its own row, so the two buttons below share theirs evenly.
            <div style={{ position: "relative", flex: "1 1 100%", minWidth: 0 }}>
              <Search
                size={13}
                strokeWidth={2.5}
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--dg-color-text-faint)",
                  pointerEvents: "none",
                }}
              />
              <input
                type="text"
                placeholder="Search staff"
                value={staffSearch}
                onChange={(e) => onStaffSearchChange(e.target.value)}
                onKeyDown={clearSearchOnEscape(() => onStaffSearchChange(""))}
                aria-label="Search staff"
                className="dg-input"
                style={{
                  paddingLeft: 30,
                  paddingRight: staffSearch ? SEARCH_CLEAR_PADDING : 12,
                  width: "100%",
                  borderRadius: "var(--dg-btn-radius)",
                }}
              />
              {staffSearch && <ClearSearchButton onClick={() => onStaffSearchChange("")} />}
            </div>
          )}
          {hasData && onRequestsToggle && (
            <ShiftRequestsButton count={requestsBadgeCount} onClick={onRequestsToggle} fill />
          )}
          {hasData && renderPrintButton(true)}
          {hasData && hasEditorTools && (
            <Button
              ref={toolsBtnRef}
              onClick={toggleTools}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              className={`dg-btn dg-btn-secondary${toolsOpen ? " dg-btn-toggled" : ""}`}
              data-tour="toolbar-tools-btn"
              style={{
                borderRadius: "var(--dg-btn-radius)",
                height: "var(--dg-toolbar-h)",
                padding: "0 12px",
                flex: onRequestsToggle ? "1 1 calc(50% - 4px)" : "0 0 auto",
                minWidth: 0,
                position: "relative",
              }}
            >
              <ToolsIcon />
              More tools
              <ChevronDown
                size={12}
                strokeWidth={2.5}
                aria-hidden
                style={{
                  color: "var(--dg-color-text-faint)",
                  transition: "transform var(--dg-duration-fast) ease",
                  transform: toolsOpen ? "rotate(180deg)" : "rotate(0deg)",
                }}
              />
            </Button>
          )}
          {hasData && hasEditorTools && toolsOpen && (
            <ToolsMenu
              triggerRef={toolsBtnRef}
              onClose={closeTools}
              onPrintOpen={onPrintOpen}
              onExportCSV={onExportCSV}
              canApplyRecurringSchedule={canApplyRecurringSchedule}
              onApplyRecurring={onApplyRecurring}
              isApplyingRecurring={isApplyingRecurring}
              canImportPrevious={canImportPrevious}
              onImportPrevious={onImportPrevious}
              isImportingPrevious={isImportingPrevious}
              onPublishHistory={onPublishHistory}
              onBulkDeleteToggle={onBulkDeleteToggle}
              isBulkDeleteMode={isBulkDeleteMode}
              reasons={reasons}
            />
          )}
        </div>
      </div>
    );
  }

  /* ── Desktop / Tablet Toolbar ───────────────────────────── */
  return (
    <div
      key="desktop"
      ref={toolbarRef}
      className="dg-toolbar-type dg-field-raised"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        rowGap: 8,
        flexWrap: "wrap",
        paddingBottom: 12,
      }}
    >
      {/* ── NAV ZONE: Time navigation + span (stays as one unit) ── */}
      <div
        ref={navZoneRef}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          minWidth: 0,
          maxWidth: "100%",
        }}
      >
        {/* Chevrons + date label */}
        <div
          data-tour="schedule-period"
          style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}
        >
          <Hint content={hint(prevLabel)} side="bottom">
            <Button
              onClick={onPrev}
              className="dg-btn dg-btn-secondary"
              style={{
                width: "var(--dg-toolbar-h)",
                height: "var(--dg-toolbar-h)",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "var(--dg-btn-radius)",
                flexShrink: 0,
              }}
              aria-label={prevLabel}
            >
              <ChevronLeft size={14} strokeWidth={2.5} />
            </Button>
          </Hint>
          <span
            style={{
              color: "var(--dg-color-text-secondary)",
              whiteSpace: "nowrap",
              flex: "0 0 auto",
              textAlign: "center",
              userSelect: "none",
            }}
          >
            {weekLabel}
          </span>
          <Hint content={hint(nextLabel)} side="bottom">
            <Button
              data-tour="schedule-next"
              onClick={onNext}
              className="dg-btn dg-btn-secondary"
              style={{
                width: "var(--dg-toolbar-h)",
                height: "var(--dg-toolbar-h)",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "var(--dg-btn-radius)",
                flexShrink: 0,
              }}
              aria-label={nextLabel}
            >
              <ChevronRight size={14} strokeWidth={2.5} />
            </Button>
          </Hint>
        </div>

        {/* Today button */}
        <Button
          onClick={onToday}
          className="dg-btn dg-btn-secondary"
          style={{
            height: "var(--dg-toolbar-h)",
            padding: "0 14px",
            borderRadius: "var(--dg-btn-radius)",
          }}
        >
          Today
        </Button>

        {/* Span selector */}
        <CustomSelect
          className="dg-view-picker"
          value={spanValue}
          options={spanOptions}
          onChange={handleSpanSelect}
          fontSize="var(--dg-fs-navigation-item)"
          fontWeight="var(--dg-type-control-weight)"
          activeFontWeight="var(--dg-type-control-weight)"
          letterSpacing="normal"
        />
      </div>

      {/* ── FILTER ZONE: Focus areas + search (wraps to row 2 on tablet) ── */}
      {hasData && (
        <div
          ref={filterZoneRef}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            // Wraps at every size, not only once the tablet layout takes over:
            // this row also renders for a frame at phone widths before the
            // media query resolves, and a rigid row there pushes its own
            // controls off the side of the screen.
            // While the field is open it shares this row with the tabs, which
            // give up width (they scroll), rather than wrapping below them.
            // Growing tabs share one row with sort and search, and the zone's
            // minimum is the tabs at their cap, so the toolbar stacks only
            // once even that doesn't fit.
            flexWrap: (searchingInline && !stackedLayout) || tabsGrow ? "nowrap" : "wrap",
            rowGap: 8,
            flex: stackedLayout ? undefined : searchingInline || tabsGrow ? "1 1 0" : "1 1 auto",
            minWidth: tabsGrow ? "auto" : 0,
            maxWidth: "100%",
            ...(stackedLayout ? { order: 3, flexBasis: "100%", width: "100%" } : {}),
          }}
        >
          {focusAreaOptions.length > 1 && (
            <ScrollableTabs
              data-tour="schedule-focus-filter"
              // On one row every area shows when there's room; short of it the
              // tabs shrink to All and four areas (no wider than long names
              // allow) and the rest scroll, so the toolbar stays one row.
              maxVisibleItems={5}
              maxVisibleWidth={420}
              growToFit={stackedLayout || tabsGrow}
              className="dg-span-tabs dg-span-tabs--light"
              style={
                stackedLayout
                  ? // A row of their own: as wide as every area, or the row.
                    { flex: "1 1 240px", minWidth: 0, maxWidth: "var(--dg-tabs-natural, 100%)" }
                  : tabsGrow
                    ? undefined
                    : { flex: "0 1 auto", minWidth: 96, maxWidth: "100%" }
              }
            >
              {focusAreaOptions.map((w) => {
                const isActive = activeFocusArea === w.id;
                return (
                  <Fragment key={w.id ?? "all"}>
                    <Button
                      onClick={() => onFocusAreaChange(w.id)}
                      className={`dg-span-tab${isActive ? " active" : ""}`}
                    >
                      {w.name}
                    </Button>
                  </Fragment>
                );
              })}
            </ScrollableTabs>
          )}
          {roomyToolbar ? (
            <>
              <SortMenuButton sortBy={sortBy} onSortByChange={onSortByChange} />
              <div
                data-toolbar-search=""
                style={{
                  position: "relative",
                  // No hard floor: the flex basis asks for a comfortable width,
                  // and a floor pushed the field out of the toolbar instead of
                  // compressing when the row ran short.
                  minWidth: 0,
                  maxWidth: 320,
                  flex: "1 1 220px",
                }}
              >
                <Search
                  size={13}
                  strokeWidth={2.5}
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--dg-color-text-faint)",
                    pointerEvents: "none",
                  }}
                />
                <input
                  type="text"
                  placeholder="Search staff"
                  value={staffSearch}
                  onChange={(e) => onStaffSearchChange(e.target.value)}
                  onKeyDown={clearSearchOnEscape(() => onStaffSearchChange(""))}
                  aria-label="Search staff"
                  className="dg-input"
                  style={{
                    paddingLeft: 30,
                    paddingRight: staffSearch ? SEARCH_CLEAR_PADDING : 12,
                    width: "100%",
                    borderRadius: "var(--dg-btn-radius)",
                  }}
                />
                {staffSearch && <ClearSearchButton onClick={() => onStaffSearchChange("")} />}
              </div>
            </>
          ) : (
            <>
              <SortMenuButton sortBy={sortBy} onSortByChange={onSortByChange} iconOnly />
              {searchOpen ? (
                <div
                  data-toolbar-search=""
                  style={{ position: "relative", flex: "1 0 240px", maxWidth: 340, minWidth: 0 }}
                >
                  <Search
                    size={13}
                    strokeWidth={2.5}
                    aria-hidden
                    style={{
                      position: "absolute",
                      left: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--dg-color-text-faint)",
                      pointerEvents: "none",
                    }}
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search staff"
                    value={staffSearch}
                    onChange={(e) => onStaffSearchChange(e.target.value)}
                    // Escape clears what was typed first, then closes the field.
                    onKeyDown={(event) => {
                      if (event.key !== "Escape") return;
                      if (event.currentTarget.value) {
                        clearSearchOnEscape(() => onStaffSearchChange(""))(event);
                        return;
                      }
                      event.preventDefault();
                      returnFocusRef.current = true;
                      setSearchOpen(false);
                    }}
                    onBlur={() => setSearchOpen(false)}
                    aria-label="Search staff"
                    className="dg-input"
                    style={{
                      paddingLeft: 30,
                      paddingRight: SEARCH_CLEAR_PADDING,
                      width: "100%",
                      borderRadius: "var(--dg-btn-radius)",
                    }}
                  />
                  <Hint content={hint("Close search")} side="bottom">
                    <CloseButton
                      size="sm"
                      aria-label="Close search"
                      // Keeps the field's focus, so its blur doesn't close it first.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={closeSearch}
                      className="dg-search-clear"
                    />
                  </Hint>
                </div>
              ) : (
                <Hint
                  content={hint(staffSearch ? `Search staff: ${staffSearch}` : "Search staff")}
                  side="bottom"
                >
                  <Button
                    ref={searchButtonRef}
                    type="button"
                    aria-label={
                      staffSearch ? `Search staff, showing "${staffSearch}"` : "Search staff"
                    }
                    data-toolbar-search-toggle=""
                    data-active={staffSearch ? "" : undefined}
                    onClick={() => setSearchOpen(true)}
                    // An active search keeps the button lit, so the filter is never hidden.
                    className={`dg-btn dg-btn-secondary${staffSearch ? " dg-btn-toggled" : ""}`}
                    style={{
                      height: "var(--dg-toolbar-h)",
                      width: "var(--dg-toolbar-h)",
                      padding: 0,
                      justifyContent: "center",
                      borderRadius: "var(--dg-btn-radius)",
                    }}
                  >
                    <Search size={14} strokeWidth={2.25} aria-hidden />
                  </Button>
                </Hint>
              )}
            </>
          )}
        </div>
      )}

      {/* ── RIGHT ZONE: Presence + Coverage + Tools ── */}
      {hasData && (
        <div
          ref={actionsZoneRef}
          data-toolbar-actions=""
          data-compact={actionsCompact ? "" : undefined}
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            // The same spacing as the controls in the other zones.
            gap: 8,
            flexWrap: "wrap",
            minWidth: 0,
            maxWidth: "100%",
          }}
        >
          {presenceSlot}

          {/* Coverage button */}
          {onCoverageToggle && (
            <Hint content={hint(builderButtonHint(builderStatus ?? null))} side="bottom">
              <Button
                data-tour="schedule-builder"
                onClick={onCoverageToggle}
                aria-label={
                  builderStatus || actionsCompact ? builderButtonName(builderStatus) : undefined
                }
                // The same face as the toolbar buttons beside it.
                className={`dg-btn dg-btn-secondary${
                  builderStatus && builderStatus !== "ready" ? " dg-builder-working" : ""
                }`}
                style={{
                  borderRadius: "var(--dg-btn-radius)",
                  height: "var(--dg-toolbar-h)",
                  padding: "0 12px",
                  position: "relative",
                }}
              >
                {builderStatus && builderStatus !== "ready" ? (
                  <span aria-hidden className="dg-cc-spinner">
                    <Loader size={14} strokeWidth={2.25} />
                  </span>
                ) : (
                  <CalendarCheck aria-hidden size={14} strokeWidth={2.25} />
                )}
                {actionsCompact ? null : (
                  <span aria-hidden={builderStatus ? true : undefined} className="dg-tabular-nums">
                    {builderButtonLabel(builderStatus)}
                  </span>
                )}
                {builderStatus === "ready" && <span aria-hidden className="dg-builder-ready-dot" />}
              </Button>
            </Hint>
          )}

          {onRequestsToggle && (
            <ShiftRequestsButton
              count={requestsBadgeCount}
              onClick={onRequestsToggle}
              compact={actionsCompact}
            />
          )}

          {renderPrintButton(false, actionsCompact)}

          {/* More tools dropdown, for editors; everyone else has Print on the toolbar */}
          {hasEditorTools && (
            <Hint content={hint("Print, export, recurring shifts, and more")} side="bottom">
              <Button
                ref={toolsBtnRef}
                onClick={toggleTools}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className={`dg-btn dg-btn-secondary${toolsOpen ? " dg-btn-toggled" : ""}`}
                aria-label={actionsCompact ? "More tools" : undefined}
                data-tour="toolbar-tools-btn"
                style={{
                  borderRadius: "var(--dg-btn-radius)",
                  height: "var(--dg-toolbar-h)",
                  padding: "0 12px",
                  position: "relative",
                }}
              >
                <ToolsIcon />
                {actionsCompact ? null : "More tools"}
                <ChevronDown
                  size={12}
                  strokeWidth={2.5}
                  aria-hidden
                  style={{
                    color: "var(--dg-color-text-faint)",
                    transition: "transform var(--dg-duration-fast) ease",
                    transform: toolsOpen ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                />
              </Button>
            </Hint>
          )}

          {hasEditorTools && toolsOpen && (
            <ToolsMenu
              triggerRef={toolsBtnRef}
              onClose={closeTools}
              onPrintOpen={onPrintOpen}
              onExportCSV={onExportCSV}
              canApplyRecurringSchedule={canApplyRecurringSchedule}
              onApplyRecurring={onApplyRecurring}
              isApplyingRecurring={isApplyingRecurring}
              canImportPrevious={canImportPrevious}
              onImportPrevious={onImportPrevious}
              isImportingPrevious={isImportingPrevious}
              onPublishHistory={onPublishHistory}
              onBulkDeleteToggle={onBulkDeleteToggle}
              isBulkDeleteMode={isBulkDeleteMode}
              reasons={reasons}
            />
          )}
        </div>
      )}
    </div>
  );
}
