"use client";

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { capitalizeFirst, pluralLabelNoun, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import type { CSSProperties, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import CustomSelect, { type SelectOption } from "@/components/CustomSelect";
import DateRangePicker from "@/components/ui/date-range-picker";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { PageTour } from "@/features/guides/PageTour";
import { reportsTourSteps } from "@/features/guides/reports-tour";
import { TableSkeleton } from "@/components/LoadingSkeletons";
import ProgressBar from "@/components/ProgressBar";
import { ProtectedRoute } from "@/components/RouteGuards";
import SetupGuard from "@/components/SetupGuard";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { MaybeHint } from "@/components/ui/hint";
import { SortIcon } from "@/components/ui/sort-icon";
import { selectedNamesHint } from "@/lib/selected-names-hint";
import { useClientFeatureFlags, useOrganizationData, usePermissions } from "@/hooks";
import { formatClientErrorMessage } from "@/lib/client-facing";
import {
  addDays,
  buildPeriodOptions,
  getWeekStart,
  parseIsoDate,
  resolvePeriodPreset,
  toIsoDate,
} from "@/lib/period-presets";
import { queryKeys } from "@/lib/query-keys";
import {
  REPORT_OPTIONS,
  exportOperationsReportCsv,
  exportOperationsReportPdf,
  fetchOperationsReport,
  fetchOperationsReportFilterOptions,
} from "@/features/reports/client/api";
import {
  type OperationsReportFilters,
  type OperationsReportPayload,
  type OperationsReportRange,
  type OperationsReportType,
} from "@/features/reports/server/operations";
import {
  buildOperationsReportMetrics,
  buildOperationsReportPreviewTable,
  formatReportCellForDisplay,
  isSortableReportColumn,
  reportRowSortOrder,
  type OperationsReportPreviewTable,
  type OperationsReportSort,
} from "@/features/reports/shared/table";
import { OUTAGE_REASONS, REPORTS_OUTAGE } from "@/lib/feature-outage";

const REPORT_PERIODS = ["current-week", "pay-period", "custom"] as const;
type QuickRange = (typeof REPORT_PERIODS)[number];
type ReportTargetControl =
  "people" | "focusAreas" | "shiftCategories" | "jobs" | "indicators" | "dates";
type ReportUiMetadata = {
  usesDateRange: boolean;
  targetControls: ReportTargetControl[];
};

type TargetEmployeeOption = OperationsReportPayload["filterOptions"]["employees"][number];

const EMPTY_REPORT_FILTERS: OperationsReportFilters = {
  employeeIds: [],
  focusAreaIds: [],
  dates: [],
};

const REPORT_UI_METADATA: Record<OperationsReportType, ReportUiMetadata> = {
  "employee-directory": {
    usesDateRange: false,
    targetControls: ["people", "focusAreas"],
  },
  "staff-hours": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "shiftCategories", "jobs", "indicators"],
  },
  "staff-activity": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "shiftCategories", "jobs", "indicators"],
  },
  "mentoring-hours": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "dates"],
  },
  "mentoring-detail": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "dates"],
  },
  coverage: {
    usesDateRange: true,
    targetControls: ["focusAreas"],
  },
  "shift-period-summary": {
    usesDateRange: true,
    targetControls: ["focusAreas"],
  },
  "shift-requests": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas"],
  },
  "absences-calloffs": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas"],
  },
  "roster-status": {
    usesDateRange: false,
    targetControls: ["people", "focusAreas"],
  },
  "certification-role-matrix": {
    usesDateRange: false,
    targetControls: ["people", "focusAreas"],
  },
  "account-access": {
    usesDateRange: false,
    targetControls: ["people", "focusAreas"],
  },
  "schedule-matrix": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "indicators"],
  },
  "shift-notes": {
    usesDateRange: true,
    targetControls: ["people", "focusAreas", "indicators", "dates"],
  },
};

function formatDateLabel(date: string): string {
  const parsed = parseIsoDate(date);
  if (!parsed) return date || "Choose date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/** Each click moves a column from ascending to descending, then back to the report's own order. */
function nextReportSort(
  current: OperationsReportSort | null,
  column: number,
): OperationsReportSort | null {
  if (current?.column !== column) return { column, dir: "asc" };
  return current.dir === "asc" ? { column, dir: "desc" } : null;
}

function ariaSortFor(
  sort: OperationsReportSort | null,
  column: number,
): "ascending" | "descending" | "none" {
  if (sort?.column !== column) return "none";
  return sort.dir === "asc" ? "ascending" : "descending";
}

function getDefaultRange(): OperationsReportRange {
  const start = getWeekStart(new Date());
  return {
    startDate: toIsoDate(start),
    endDate: toIsoDate(addDays(start, 6)),
  };
}

function serializeFilters(filters: OperationsReportFilters): string {
  return JSON.stringify({
    employeeIds: [...(filters.employeeIds ?? [])].sort(),
    focusAreaIds: [...(filters.focusAreaIds ?? [])].sort((left, right) => left - right),
    shiftCategoryIds: [...(filters.shiftCategoryIds ?? [])].sort((left, right) => left - right),
    jobIds: [...(filters.jobIds ?? [])].sort((left, right) => left - right),
    indicatorTypeIds: [...(filters.indicatorTypeIds ?? [])].sort((left, right) => left - right),
    dates: [...(filters.dates ?? [])].sort(),
  });
}

function employeeMatchesFocusAreas(
  employee: TargetEmployeeOption,
  focusAreaIds: number[],
): boolean {
  if (focusAreaIds.length === 0) return true;
  return employee.focusAreaIds.some((id) => focusAreaIds.includes(id));
}

function TargetDropdown({
  children,
  clearDisabled = false,
  disabled = false,
  onClear,
  summary,
  summaryHint,
  title,
  tourName,
}: {
  title: string;
  /** What a guide calls this filter. */
  tourName?: string;
  summary: string;
  /** The names behind a "N selected" summary. */
  summaryHint?: string | null;
  disabled?: boolean;
  clearDisabled?: boolean;
  onClear?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  return (
    <div style={controlLabelStyle} data-tour={tourName}>
      {title}
      <MaybeHint content={open ? null : summaryHint}>
        <Button
          ref={anchorRef}
          aria-label={title}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="dg-input"
          disabled={disabled}
          onClick={() => setOpen((current) => !current)}
          style={targetDropdownButtonStyle}
          type="button"
        >
          <span style={targetDropdownSummaryStyle}>{summary}</span>
          <ChevronDown
            size={16}
            style={{
              color: "var(--dg-color-text-faint)",
              flexShrink: 0,
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform var(--dg-duration-fast) ease",
            }}
          />
        </Button>
      </MaybeHint>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverContent
          anchor={anchorRef}
          align="start"
          className="dg-menu"
          collisionPadding={12}
          positionMethod="fixed"
          side="bottom"
          sideOffset={6}
          style={targetDropdownPopoverStyle}
        >
          {onClear ? (
            <div style={targetDropdownHeaderStyle}>
              <div style={targetDropdownTitleStyle}>{title}</div>
              <Button
                className="dg-btn dg-btn-secondary"
                disabled={clearDisabled}
                onClick={onClear}
                style={targetClearButtonStyle}
                type="button"
              >
                Clear
              </Button>
            </div>
          ) : null}
          {children}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function ExportMenu({
  disabled,
  disabledReason,
  csvDisabledReason,
  exportingFormat,
  onExport,
}: {
  /** Why CSV alone is off, while PDF still works. */
  csvDisabledReason: string | null;
  disabled: boolean;
  /** Why Export is off, shown on hover; null while an export runs. */
  disabledReason: string | null;
  exportingFormat: "csv" | "pdf" | null;
  onExport: (format: "csv" | "pdf") => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  const selectFormat = (format: "csv" | "pdf") => {
    setOpen(false);
    onExport(format);
  };

  return (
    <>
      <MaybeHint content={disabled ? disabledReason : null}>
        <Button
          ref={anchorRef}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="Export"
          data-tour="reports-export"
          className="dg-btn dg-btn-primary"
          disabled={disabled}
          // Selecting a format closes the popover, so the spinner on the menu
          // items below never gets to render. The trigger is what stays on
          // screen for the export, so it carries the pending state.
          loading={exportingFormat != null}
          onClick={() => setOpen((current) => !current)}
          type="button"
        >
          Export
          <ChevronDown size={16} />
        </Button>
      </MaybeHint>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverContent
          anchor={anchorRef}
          align="end"
          className="dg-menu"
          collisionPadding={12}
          positionMethod="fixed"
          side="bottom"
          sideOffset={6}
          role="menu"
          style={{ minWidth: "var(--anchor-width)" }}
        >
          <Button
            className="dg-menu-item"
            disabled={exportingFormat != null}
            loading={exportingFormat === "pdf"}
            onClick={() => selectFormat("pdf")}
            role="menuitem"
            type="button"
          >
            Export PDF
          </Button>
          <MaybeHint content={csvDisabledReason} side="left">
            <Button
              className="dg-menu-item"
              disabled={exportingFormat != null || csvDisabledReason != null}
              loading={exportingFormat === "csv"}
              onClick={() => selectFormat("csv")}
              role="menuitem"
              type="button"
            >
              Export CSV
            </Button>
          </MaybeHint>
        </PopoverContent>
      </Popover>
    </>
  );
}

function ReportsContent() {
  const router = useRouter();
  const permissions = usePermissions();
  const featureFlags = useClientFeatureFlags();
  const { org, loading: orgLoading } = useOrganizationData({
    includeAssignmentDefinitionCompatibility: false,
  });
  const hasReportsPermission =
    !permissions.isUserViewActive &&
    (permissions.isSuperAdmin === true || permissions.canViewReports === true);
  const canAccessReports = hasReportsPermission && featureFlags.reports;
  const orgId = permissions.orgId ?? org?.id ?? null;
  const [report, setReport] = useState<OperationsReportType>("staff-hours");
  const [quickRange, setQuickRange] = useState<QuickRange>("current-week");
  const [range, setRange] = useState<OperationsReportRange>(() => getDefaultRange());
  const [customRangeSelected, setCustomRangeSelected] = useState(false);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [selectedFocusAreaIds, setSelectedFocusAreaIds] = useState<number[]>([]);
  const [selectedShiftCategoryIds, setSelectedShiftCategoryIds] = useState<number[]>([]);
  const [selectedJobIds, setSelectedJobIds] = useState<number[]>([]);
  const [selectedIndicatorTypeIds, setSelectedIndicatorTypeIds] = useState<number[]>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [appliedRequest, setAppliedRequest] = useState<{
    report: OperationsReportType;
    range: OperationsReportRange;
    filters: OperationsReportFilters;
    filtersKey: string;
  } | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"csv" | "pdf" | null>(null);
  const [sort, setSort] = useState<OperationsReportSort | null>(null);
  const reportMetadata = REPORT_UI_METADATA[report];
  const showsPeopleTarget = reportMetadata.targetControls.includes("people");
  const showsFocusAreaTarget = reportMetadata.targetControls.includes("focusAreas");
  const showsShiftCategoryTarget = reportMetadata.targetControls.includes("shiftCategories");
  const showsJobTarget = reportMetadata.targetControls.includes("jobs");
  const showsIndicatorTarget = reportMetadata.targetControls.includes("indicators");
  const showsDatesTarget = reportMetadata.targetControls.includes("dates");
  const reportFilters = useMemo<OperationsReportFilters>(
    () => ({
      employeeIds: showsPeopleTarget ? selectedEmployeeIds : [],
      focusAreaIds: showsFocusAreaTarget ? selectedFocusAreaIds : [],
      shiftCategoryIds:
        showsShiftCategoryTarget && selectedShiftCategoryIds.length > 0
          ? selectedShiftCategoryIds
          : undefined,
      jobIds: showsJobTarget && selectedJobIds.length > 0 ? selectedJobIds : undefined,
      indicatorTypeIds:
        showsIndicatorTarget && selectedIndicatorTypeIds.length > 0
          ? selectedIndicatorTypeIds
          : undefined,
      dates: showsDatesTarget ? selectedDates : [],
    }),
    [
      selectedDates,
      selectedEmployeeIds,
      selectedFocusAreaIds,
      selectedIndicatorTypeIds,
      selectedJobIds,
      selectedShiftCategoryIds,
      showsDatesTarget,
      showsFocusAreaTarget,
      showsIndicatorTarget,
      showsJobTarget,
      showsPeopleTarget,
      showsShiftCategoryTarget,
    ],
  );
  const filtersKey = useMemo(() => serializeFilters(reportFilters), [reportFilters]);
  const focusAreaTerm = pluralLabelNoun(
    org?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea,
  );
  const reportOptions = useMemo(
    () =>
      REPORT_OPTIONS.map((option) =>
        option.value === "certification-role-matrix"
          ? {
              ...option,
              label: `${capitalizeFirst(pluralLabelNoun(org?.certificationLabel || "Certifications"))} and ${pluralLabelNoun(org?.roleLabel || "Roles")}`,
            }
          : option,
      ) as SelectOption<OperationsReportType>[],
    [org?.certificationLabel, org?.roleLabel],
  );
  const quickRangeOptions = useMemo(
    () => buildPeriodOptions(REPORT_PERIODS, range, org?.payPeriodStartDate, customRangeSelected),
    [customRangeSelected, org?.payPeriodStartDate, range],
  );

  useEffect(() => {
    if (permissions.isLoading) return;
    if (!hasReportsPermission) {
      toast.info("Reports aren't included in your permissions.");
      router.replace("/dashboard");
    }
  }, [hasReportsPermission, permissions.isLoading, router]);

  const resetAppliedReport = () => {
    setAppliedRequest(null);
    setSort(null);
  };

  const updateRange = (nextRange: OperationsReportRange) => {
    setRange(nextRange);
    setSelectedDates([]);
    resetAppliedReport();
  };

  const updateCustomRange = (nextRange: OperationsReportRange) => {
    setCustomRangeSelected(true);
    updateRange(nextRange);
  };

  const updateQuickRange = (nextQuickRange: QuickRange) => {
    setQuickRange(nextQuickRange);
    resetAppliedReport();
    if (nextQuickRange === "custom") return;
    setCustomRangeSelected(false);
    const resolved = resolvePeriodPreset(nextQuickRange, org?.payPeriodStartDate);
    if (resolved) {
      updateRange(resolved);
      return;
    }
    if (nextQuickRange === "pay-period") {
      toast.info("Set a pay period start date in Settings > Schedule Rules to use this range.");
      setQuickRange("current-week");
      updateRange(
        resolvePeriodPreset("current-week", org?.payPeriodStartDate) ?? getDefaultRange(),
      );
    }
  };

  const handleReportChange = (nextReport: OperationsReportType) => {
    const nextMetadata = REPORT_UI_METADATA[nextReport];
    setReport(nextReport);
    if (!nextMetadata.targetControls.includes("people")) {
      setSelectedEmployeeIds([]);
    }
    if (!nextMetadata.targetControls.includes("focusAreas")) {
      setSelectedFocusAreaIds([]);
    }
    if (!nextMetadata.targetControls.includes("shiftCategories")) {
      setSelectedShiftCategoryIds([]);
    }
    if (!nextMetadata.targetControls.includes("jobs")) {
      setSelectedJobIds([]);
    }
    if (!nextMetadata.targetControls.includes("indicators")) {
      setSelectedIndicatorTypeIds([]);
    }
    if (!nextMetadata.targetControls.includes("dates")) {
      setSelectedDates([]);
    }
    resetAppliedReport();
  };

  // Dropdown lists only. This used to request the whole unfiltered report to
  // read five option arrays off it, then request the whole report again for
  // every filtered generate of the same range (build plan item 30).
  const targetOptionsQuery = useQuery({
    queryKey: orgId
      ? queryKeys.reports.operationsOptions(orgId, range.startDate, range.endDate)
      : ["reports", "operations", "options", "none"],
    queryFn: () => fetchOperationsReportFilterOptions({ orgId: orgId!, range }),
    enabled: Boolean(orgId) && canAccessReports && reportMetadata.targetControls.length > 0,
    staleTime: 30_000,
  });

  const reportsQuery = useQuery({
    queryKey:
      orgId && appliedRequest
        ? queryKeys.reports.operations(
            orgId,
            appliedRequest.range.startDate,
            appliedRequest.range.endDate,
            `${appliedRequest.report}|${appliedRequest.filtersKey}`,
          )
        : ["reports", "operations", "preview", "none"],
    queryFn: () =>
      fetchOperationsReport({
        orgId: orgId!,
        range: appliedRequest!.range,
        report: appliedRequest!.report,
        filters: appliedRequest!.filters,
      }),
    enabled: Boolean(orgId) && canAccessReports && appliedRequest != null,
    staleTime: 30_000,
  });

  const preview = useMemo(
    () =>
      appliedRequest && reportsQuery.data
        ? buildOperationsReportPreviewTable(reportsQuery.data, appliedRequest.report)
        : null,
    [appliedRequest, reportsQuery.data],
  );
  const metrics = useMemo(
    () =>
      appliedRequest && reportsQuery.data
        ? buildOperationsReportMetrics(reportsQuery.data, appliedRequest.report)
        : [],
    [appliedRequest, reportsQuery.data],
  );
  const visibleRows = preview?.rows ?? [];
  const activeSort =
    preview && sort && isSortableReportColumn(preview.columns, sort.column) ? sort : null;
  const handleSort = useCallback(
    (column: number) => setSort((current) => nextReportSort(current, column)),
    [],
  );
  const visibleRowOrder = useMemo(
    () =>
      activeSort
        ? reportRowSortOrder(visibleRows, activeSort.column, activeSort.dir)
        : visibleRows.map((_, index) => index),
    [activeSort, visibleRows],
  );
  const hasVisibleRows = preview != null && visibleRows.length > 0;
  const hasExportableRows = visibleRows.length > 0;
  const isLoading =
    permissions.isLoading || orgLoading || reportsQuery.isLoading || targetOptionsQuery.isLoading;
  const optionsPayload = targetOptionsQuery.data ?? reportsQuery.data;
  const employeeOptions = optionsPayload?.filterOptions.employees ?? [];
  const focusAreaOptions = optionsPayload?.filterOptions.focusAreas ?? [];
  const shiftCategoryOptions = optionsPayload?.filterOptions.shiftCategories ?? [];
  const jobOptions = optionsPayload?.filterOptions.jobs ?? [];
  const indicatorOptions = optionsPayload?.filterOptions.indicators ?? [];
  const dateOptions = optionsPayload?.filterOptions.dates ?? [];
  const visibleEmployeeOptions = useMemo(
    () =>
      employeeOptions.filter((employee) =>
        employeeMatchesFocusAreas(employee, selectedFocusAreaIds),
      ),
    [employeeOptions, selectedFocusAreaIds],
  );
  const focusAreaSummary =
    selectedFocusAreaIds.length === 0
      ? `All ${focusAreaTerm}`
      : `${selectedFocusAreaIds.length} selected`;
  const peopleSummary =
    selectedEmployeeIds.length === 0 ? "All people" : `${selectedEmployeeIds.length} selected`;
  const datesSummary =
    selectedDates.length === 0 ? "All dates" : `${selectedDates.length} selected`;
  const shiftCategorySummary =
    selectedShiftCategoryIds.length === 0
      ? "All shifts"
      : `${selectedShiftCategoryIds.length} selected`;
  const jobsSummary =
    selectedJobIds.length === 0 ? "All jobs" : `${selectedJobIds.length} selected`;
  const indicatorSummary =
    selectedIndicatorTypeIds.length === 0
      ? "All schedule notes"
      : `${selectedIndicatorTypeIds.length} selected`;

  if (hasReportsPermission && !permissions.isLoading && !featureFlags.reports) {
    return (
      <main
        style={{
          minHeight: "calc(100dvh - var(--dg-app-shell-header-height))",
          background: "var(--dg-color-bg)",
          padding: "clamp(16px, 3vw, 32px) var(--dg-page-gutter)",
        }}
      >
        <EmptyState heading={REPORTS_OUTAGE.title} description={REPORTS_OUTAGE.body} />
      </main>
    );
  }

  if (permissions.isLoading || !canAccessReports) {
    return <ProgressBar loading />;
  }

  const handleExport = async (format: "csv" | "pdf") => {
    if (!orgId || !appliedRequest) return;
    setExportingFormat(format);
    try {
      if (format === "pdf") {
        await exportOperationsReportPdf({
          orgId,
          range: appliedRequest.range,
          report,
          filters: appliedRequest.filters,
          sort: activeSort ?? undefined,
        });
      } else {
        await exportOperationsReportCsv({
          orgId,
          range: appliedRequest.range,
          report,
          filters: appliedRequest.filters,
          sort: activeSort ?? undefined,
        });
      }
      toast.success(`${format.toUpperCase()} report exported`);
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't export that report. Try again."));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleGenerateReport = () => {
    setSort(null);
    setAppliedRequest({
      report,
      range: { ...range },
      filters: reportFilters,
      filtersKey,
    });
  };

  const updateSelectedFocusAreas = (nextFocusAreaIds: number[]) => {
    resetAppliedReport();
    setSelectedFocusAreaIds(nextFocusAreaIds);
    setSelectedEmployeeIds((current) => {
      if (nextFocusAreaIds.length === 0) return current;
      const eligibleEmployeeIds = new Set(
        employeeOptions
          .filter((employee) => employeeMatchesFocusAreas(employee, nextFocusAreaIds))
          .map((employee) => employee.id),
      );
      return current.filter((employeeId) => eligibleEmployeeIds.has(employeeId));
    });
  };

  return (
    <main
      style={{
        minHeight: "calc(100dvh - var(--dg-app-shell-header-height))",
        background: "var(--dg-color-bg)",
        color: "var(--dg-color-text-primary)",
        padding: "clamp(16px, 3vw, 32px) var(--dg-page-gutter)",
      }}
    >
      <ProgressBar loading={isLoading || reportsQuery.isFetching} />

      <div data-testid="reports-content" style={reportsContentStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 16,
            alignItems: "flex-start",
            flexWrap: "wrap",
            marginBottom: 20,
          }}
        >
          <div>
            <h1
              style={{
                color: "var(--dg-color-text-primary)",
                fontSize: "var(--dg-type-page-title-size)",
                fontWeight: 700,
                lineHeight: 1.1,
                margin: 0,
              }}
            >
              Reports
            </h1>
          </div>
          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              justifyContent: "flex-end",
              maxWidth: "100%",
              minWidth: 0,
            }}
          >
            <div data-testid="reports-run-actions" style={reportsRunActionsStyle}>
              {appliedRequest ? (
                <>
                  <Button
                    className="dg-btn dg-btn-secondary"
                    onClick={() => reportsQuery.refetch()}
                    type="button"
                  >
                    Refresh
                  </Button>
                  <Button
                    className="dg-btn dg-btn-secondary"
                    onClick={resetAppliedReport}
                    type="button"
                  >
                    Close
                  </Button>
                </>
              ) : null}
              <Button
                className="dg-btn dg-btn-primary"
                data-tour="reports-run"
                onClick={handleGenerateReport}
                type="button"
              >
                Generate report
              </Button>
            </div>
            <ExportMenu
              csvDisabledReason={featureFlags.csvExport ? null : OUTAGE_REASONS.export}
              disabled={
                !appliedRequest ||
                !reportsQuery.data ||
                !hasExportableRows ||
                exportingFormat != null
              }
              disabledReason={
                exportingFormat != null
                  ? null
                  : !appliedRequest || !reportsQuery.data
                    ? "Generate the report first"
                    : !hasExportableRows
                      ? "This report has no rows to export"
                      : null
              }
              exportingFormat={exportingFormat}
              onExport={handleExport}
            />
          </div>
        </div>
        {orgId ? (
          <PageTour
            orgId={orgId}
            tours={{ "reports-tour": () => reportsTourSteps({ areasLabel: focusAreaTerm }) }}
          />
        ) : null}

        <section data-testid="reports-settings" style={reportsSettingsStyle}>
          <div
            data-testid="reports-filter-controls"
            className="dg-field-raised"
            style={reportsFilterControlsStyle}
          >
            <label style={controlLabelStyle} data-tour="reports-report">
              Report
              <CustomSelect
                ariaLabel="Report"
                onChange={handleReportChange}
                options={reportOptions}
                style={fullWidthControlStyle}
                value={report}
              />
            </label>
            {reportMetadata.usesDateRange ? (
              <label style={controlLabelStyle} data-tour="reports-range">
                Range
                <CustomSelect
                  ariaLabel="Range"
                  onChange={updateQuickRange}
                  options={quickRangeOptions}
                  style={fullWidthControlStyle}
                  value={quickRange}
                />
              </label>
            ) : null}
            {reportMetadata.usesDateRange && quickRange === "custom" ? (
              <label style={controlLabelStyle}>
                Date range
                <DateRangePicker
                  label="Date range"
                  onChange={(next) => updateCustomRange({ startDate: next.from, endDate: next.to })}
                  value={{ from: range.startDate, to: range.endDate }}
                />
              </label>
            ) : null}
            {showsFocusAreaTarget ? (
              <TargetDropdown
                clearDisabled={selectedFocusAreaIds.length === 0}
                onClear={() => {
                  updateSelectedFocusAreas([]);
                }}
                summary={focusAreaSummary}
                summaryHint={selectedNamesHint(
                  focusAreaOptions
                    .filter((option) => selectedFocusAreaIds.includes(Number(option.id)))
                    .map((option) => option.label),
                )}
                title={capitalizeFirst(focusAreaTerm)}
                tourName="reports-areas"
              >
                <div style={targetListStyle}>
                  {focusAreaOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>No {focusAreaTerm}</div>
                  ) : (
                    focusAreaOptions.map((option) => {
                      const id = Number(option.id);
                      return (
                        <label key={option.id} style={targetCheckStyle}>
                          <input
                            checked={selectedFocusAreaIds.includes(id)}
                            onChange={(event) => {
                              const nextFocusAreaIds = event.target.checked
                                ? [...selectedFocusAreaIds, id]
                                : selectedFocusAreaIds.filter((value) => value !== id);
                              updateSelectedFocusAreas(nextFocusAreaIds);
                            }}
                            type="checkbox"
                          />
                          {option.label}
                        </label>
                      );
                    })
                  )}
                </div>
              </TargetDropdown>
            ) : null}
            {showsPeopleTarget ? (
              <TargetDropdown
                clearDisabled={selectedEmployeeIds.length === 0}
                onClear={() => {
                  setSelectedEmployeeIds([]);
                  resetAppliedReport();
                }}
                summary={peopleSummary}
                summaryHint={selectedNamesHint(
                  employeeOptions
                    .filter((option) => selectedEmployeeIds.includes(option.id))
                    .map((option) => option.label),
                )}
                title="People"
                tourName="reports-people"
              >
                <div style={targetListStyle}>
                  {visibleEmployeeOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>
                      {selectedFocusAreaIds.length === 0
                        ? "No people yet"
                        : `No people in the selected ${focusAreaTerm}`}
                    </div>
                  ) : (
                    visibleEmployeeOptions.map((option) => (
                      <label key={option.id} style={targetCheckStyle}>
                        <input
                          checked={selectedEmployeeIds.includes(option.id)}
                          onChange={(event) => {
                            resetAppliedReport();
                            setSelectedEmployeeIds((current) =>
                              event.target.checked
                                ? [...current, option.id]
                                : current.filter((value) => value !== option.id),
                            );
                          }}
                          type="checkbox"
                        />
                        {option.label}
                      </label>
                    ))
                  )}
                </div>
              </TargetDropdown>
            ) : null}
            {showsShiftCategoryTarget ? (
              <TargetDropdown
                clearDisabled={selectedShiftCategoryIds.length === 0}
                onClear={() => {
                  setSelectedShiftCategoryIds([]);
                  resetAppliedReport();
                }}
                summary={shiftCategorySummary}
                summaryHint={selectedNamesHint(
                  shiftCategoryOptions
                    .filter((option) => selectedShiftCategoryIds.includes(Number(option.id)))
                    .map((option) => option.label),
                )}
                title="Shifts"
                tourName="reports-shifts"
              >
                <div style={targetListStyle}>
                  {shiftCategoryOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>No shifts</div>
                  ) : (
                    shiftCategoryOptions.map((option, index) => {
                      const id = Number(option.id);
                      const startsGroup =
                        option.focusArea != null &&
                        option.focusArea !== shiftCategoryOptions[index - 1]?.focusArea;
                      return (
                        <Fragment key={option.id}>
                          {startsGroup ? (
                            <div style={targetGroupHeadingStyle}>{option.focusArea}</div>
                          ) : null}
                          <label style={targetCheckStyle}>
                            <input
                              checked={selectedShiftCategoryIds.includes(id)}
                              onChange={(event) => {
                                resetAppliedReport();
                                setSelectedShiftCategoryIds((current) =>
                                  event.target.checked
                                    ? [...current, id]
                                    : current.filter((value) => value !== id),
                                );
                              }}
                              type="checkbox"
                            />
                            {option.label}
                          </label>
                        </Fragment>
                      );
                    })
                  )}
                </div>
              </TargetDropdown>
            ) : null}
            {showsJobTarget ? (
              <TargetDropdown
                clearDisabled={selectedJobIds.length === 0}
                onClear={() => {
                  setSelectedJobIds([]);
                  resetAppliedReport();
                }}
                summary={jobsSummary}
                summaryHint={selectedNamesHint(
                  jobOptions
                    .filter((option) => selectedJobIds.includes(Number(option.id)))
                    .map((option) => option.label),
                )}
                title="Jobs"
                tourName="reports-jobs"
              >
                <div style={targetListStyle}>
                  {jobOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>No jobs</div>
                  ) : (
                    jobOptions.map((option) => {
                      const id = Number(option.id);
                      return (
                        <label key={option.id} style={targetCheckStyle}>
                          <input
                            checked={selectedJobIds.includes(id)}
                            onChange={(event) => {
                              resetAppliedReport();
                              setSelectedJobIds((current) =>
                                event.target.checked
                                  ? [...current, id]
                                  : current.filter((value) => value !== id),
                              );
                            }}
                            type="checkbox"
                          />
                          {option.label}
                        </label>
                      );
                    })
                  )}
                </div>
              </TargetDropdown>
            ) : null}
            {showsIndicatorTarget ? (
              <TargetDropdown
                clearDisabled={selectedIndicatorTypeIds.length === 0}
                onClear={() => {
                  setSelectedIndicatorTypeIds([]);
                  resetAppliedReport();
                }}
                summary={indicatorSummary}
                summaryHint={selectedNamesHint(
                  indicatorOptions
                    .filter((option) => selectedIndicatorTypeIds.includes(Number(option.id)))
                    .map((option) => option.label),
                )}
                title="Schedule notes"
                tourName="reports-notes"
              >
                <div style={targetListStyle}>
                  {indicatorOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>No schedule notes</div>
                  ) : (
                    indicatorOptions.map((option) => {
                      const id = Number(option.id);
                      return (
                        <label key={option.id} style={targetCheckStyle}>
                          <input
                            checked={selectedIndicatorTypeIds.includes(id)}
                            onChange={(event) => {
                              resetAppliedReport();
                              setSelectedIndicatorTypeIds((current) =>
                                event.target.checked
                                  ? [...current, id]
                                  : current.filter((value) => value !== id),
                              );
                            }}
                            type="checkbox"
                          />
                          {option.label}
                        </label>
                      );
                    })
                  )}
                </div>
              </TargetDropdown>
            ) : null}
            {showsDatesTarget ? (
              <TargetDropdown
                clearDisabled={selectedDates.length === 0}
                onClear={() => {
                  setSelectedDates([]);
                  resetAppliedReport();
                }}
                summary={datesSummary}
                summaryHint={selectedNamesHint([...selectedDates].sort().map(formatDateLabel))}
                title="Dates"
              >
                <div style={targetListStyle}>
                  {dateOptions.length === 0 ? (
                    <div style={targetEmptyStyle}>No dates in this range</div>
                  ) : (
                    dateOptions.map((date) => (
                      <label key={date} style={targetCheckStyle}>
                        <input
                          checked={selectedDates.includes(date)}
                          onChange={(event) => {
                            resetAppliedReport();
                            setSelectedDates((current) =>
                              event.target.checked
                                ? [...current, date]
                                : current.filter((value) => value !== date),
                            );
                          }}
                          type="checkbox"
                        />
                        <span className="dg-tabular-nums">{formatDateLabel(date)}</span>
                      </label>
                    ))
                  )}
                </div>
              </TargetDropdown>
            ) : null}
          </div>
        </section>

        {appliedRequest ? null : (
          <EmptyState
            data-testid="reports-start"
            heading="No report yet"
            description="Choose a report and its dates."
          />
        )}

        {appliedRequest && reportsQuery.error ? (
          <EmptyState
            description="Change the filters or refresh."
            heading={formatClientErrorMessage(
              reportsQuery.error,
              "Couldn't load reports. Try again.",
            )}
          />
        ) : null}

        {appliedRequest && reportsQuery.data && hasVisibleRows ? (
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 10,
              marginBottom: 18,
            }}
          >
            {metrics.map((metric) => (
              <div key={metric.label} data-stat-card style={metricStyle}>
                <div style={metricLabelStyle}>{metric.label}</div>
                <div className="dg-tabular-nums" style={metricValueStyle}>
                  {metric.value}
                </div>
              </div>
            ))}
          </section>
        ) : null}

        {appliedRequest && !reportsQuery.error ? (
          <section style={hasVisibleRows ? tableShellStyle : undefined}>
            {!reportsQuery.data ? (
              <TableSkeleton label="Loading the report" />
            ) : hasVisibleRows ? (
              <div style={{ overflowX: "auto" }}>
                <ReportPreviewTable
                  activeSort={activeSort}
                  onSort={handleSort}
                  preview={preview}
                  rowOrder={visibleRowOrder}
                />
              </div>
            ) : (
              <EmptyState
                data-testid="reports-empty-state"
                description="Try other dates or filters."
                heading={preview?.emptyText}
                size="compact"
              />
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}

// Content width is the floor; with room to spare the fields share the rest
// of the row so the toolbar spans the page.
const controlLabelStyle: CSSProperties = {
  display: "grid",
  flex: "1 1 auto",
  maxWidth: "100%",
  gap: 6,
  color: "var(--dg-type-field-title-color)",
  fontSize: "var(--dg-type-field-title-size)",
  fontWeight: "var(--dg-type-field-title-weight)",
  letterSpacing: "var(--dg-type-field-title-letter-spacing)",
  lineHeight: "var(--dg-type-field-title-line-height)",
  minWidth: 0,
};

const reportsContentStyle: CSSProperties = {
  margin: 0,
  maxWidth: "none",
  width: "100%",
};

const reportsRunActionsStyle: CSSProperties = {
  alignItems: "center",
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  justifyContent: "flex-end",
  minWidth: 0,
};

const reportsSettingsStyle: CSSProperties = {
  marginBottom: 18,
};

// A wrapping row where each field is at least as wide as its own value, so
// "Custom (Aug 30 - Oct 3)" and "Aug 30 - Oct 3, 2026" both show in full and
// "All jobs" does not sit in a column sized for them.
const reportsFilterControlsStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 12,
  alignItems: "flex-end",
};

const fullWidthControlStyle: CSSProperties = {
  display: "block",
  minWidth: 0,
  width: "100%",
};

const metricStyle: CSSProperties = {
  border: "1px solid var(--dg-color-border)",
  borderRadius: "var(--dg-radius-md)",
  background: "var(--dg-color-surface)",
  padding: 14,
};

const metricLabelStyle: CSSProperties = {
  color: "var(--dg-color-text-muted)",
  fontSize: "var(--dg-fs-caption)",
  fontWeight: 700,
  marginBottom: 6,
};

const metricValueStyle: CSSProperties = {
  fontSize: "var(--dg-fs-title)",
  fontWeight: 700,
};

const targetDropdownButtonStyle: CSSProperties = {
  alignItems: "center",
  cursor: "pointer",
  display: "flex",
  fontFamily: "inherit",
  gap: 8,
  justifyContent: "space-between",
  minHeight: "var(--dg-toolbar-h)",
  minWidth: 0,
  padding: "0 10px 0 12px",
  textAlign: "left",
  width: "100%",
};

const targetDropdownTitleStyle: CSSProperties = {
  color: "var(--dg-color-text-primary)",
  fontSize: "var(--dg-fs-body)",
  fontWeight: 600,
};

const targetDropdownSummaryStyle: CSSProperties = {
  color: "var(--dg-color-text-secondary)",
  flex: 1,
  fontSize: "var(--dg-type-control-size)",
  fontWeight: 500,
  minWidth: 0,
  overflowX: "clip",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const targetDropdownPopoverStyle: CSSProperties = {
  background: "var(--dg-color-surface)",
  border: "1px solid var(--dg-color-border)",
  borderRadius: "var(--dg-radius-md)",
  boxShadow: "0 18px 40px rgba(0, 0, 0, 0.14)",
  maxHeight: "min(420px, calc(100vh - 80px))",
  overflowY: "auto",
  padding: 12,
  minWidth: "max(var(--anchor-width), 240px)",
  width: "max-content",
  maxWidth: "min(340px, calc(100vw - 32px))",
};

const targetDropdownHeaderStyle: CSSProperties = {
  alignItems: "center",
  display: "flex",
  gap: 12,
  justifyContent: "space-between",
  marginBottom: 10,
};

const targetClearButtonStyle: CSSProperties = {
  height: 30,
  minHeight: 30,
  padding: "0 10px",
};

const targetListStyle: CSSProperties = {
  display: "grid",
  gap: 8,
  maxHeight: 240,
  overflowY: "auto",
  paddingRight: 4,
};

const targetCheckStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontSize: "var(--dg-fs-body)",
};

const targetGroupHeadingStyle: CSSProperties = {
  color: "var(--dg-color-text-muted)",
  fontSize: "var(--dg-fs-caption)",
  fontWeight: 600,
  paddingTop: 4,
};

const targetEmptyStyle: CSSProperties = {
  color: "var(--dg-color-text-muted)",
  fontSize: "var(--dg-fs-caption)",
};

const tableShellStyle: CSSProperties = {
  border: "1px solid var(--dg-color-border)",
  borderRadius: "var(--dg-radius-md)",
  background: "var(--dg-color-surface)",
  overflow: "hidden",
};

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "var(--dg-fs-body)",
};

const thStyle: CSSProperties = {
  textAlign: "left",
  padding: "12px 14px",
  borderBottom: "1px solid var(--dg-color-border)",
  color: "var(--dg-type-table-heading-color)",
  fontSize: "var(--dg-type-table-heading-size)",
  fontWeight: "var(--dg-type-table-heading-weight)",
  letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
  lineHeight: "var(--dg-type-table-heading-line-height)",
  whiteSpace: "nowrap",
};

interface ReportPreviewTableProps {
  preview: OperationsReportPreviewTable;
  rowOrder: number[];
  activeSort: OperationsReportSort | null;
  onSort: (column: number) => void;
}

// Memoized: a Schedule matrix can hold tens of thousands of cells, and the
// page's own state (menus, filters) changes far more often than the table.
const ReportPreviewTable = memo(function ReportPreviewTable({
  preview,
  rowOrder,
  activeSort,
  onSort,
}: ReportPreviewTableProps) {
  return (
    <table style={tableStyle}>
      <thead>
        <tr>
          {preview.columns.map((column, columnIndex) =>
            column.sortable === false ? (
              <th key={`${column.label}-${columnIndex}`} style={thStyle}>
                {column.label}
              </th>
            ) : (
              <th
                aria-sort={ariaSortFor(activeSort, columnIndex)}
                key={`${column.label}-${columnIndex}`}
                style={thStyle}
              >
                <button
                  onClick={() => onSort(columnIndex)}
                  style={sortHeaderButtonStyle}
                  type="button"
                >
                  {column.label}
                  <SortIcon
                    active={activeSort?.column === columnIndex}
                    dir={activeSort?.column === columnIndex ? activeSort.dir : "asc"}
                  />
                </button>
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {rowOrder.map((rowIndex, position) => (
          <tr key={rowIndex} style={position % 2 === 1 ? stripedRowStyle : undefined}>
            {preview.columns.map((column, columnIndex) => (
              <td key={`${column.label}-${columnIndex}`} style={tdStyle}>
                {formatReportCellForDisplay(preview.rows[rowIndex][columnIndex])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
});

// The button carries the heading's own type so a sortable heading reads like a plain one.
const sortHeaderButtonStyle: CSSProperties = {
  alignItems: "center",
  background: "none",
  border: 0,
  color: "inherit",
  cursor: "pointer",
  display: "flex",
  font: "inherit",
  gap: 6,
  letterSpacing: "inherit",
  padding: 0,
  textAlign: "left",
  whiteSpace: "nowrap",
  width: "100%",
};

const tdStyle: CSSProperties = {
  padding: "12px 14px",
  borderBottom: "1px solid var(--dg-color-border-subtle)",
  verticalAlign: "top",
  whiteSpace: "nowrap",
};

const stripedRowStyle: CSSProperties = {
  background: "var(--dg-color-bg-secondary)",
};

export function ReportsPageContent() {
  return (
    <ProtectedRoute>
      <SetupGuard>
        <ReportsContent />
      </SetupGuard>
    </ProtectedRoute>
  );
}

export default ReportsPageContent;
