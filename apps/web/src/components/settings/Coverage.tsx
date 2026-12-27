"use client";

import { changeFailedMessage } from "@/lib/organization-view-cookie";
import { ChevronDown } from "lucide-react";
import React, { useMemo, useState } from "react";
import type {
  AssignableShiftOption,
  CoverageRequirement,
  FocusArea,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftDisplayMode,
} from "@/types";
import { saveCoverageRequirementsBatch } from "@/features/settings/client";
import { Button } from "@/components/Button";
import { buildShiftDisplayParts, getQualificationSeniorityRank } from "@/lib/assignable-shifts";
import {
  getJobPlacementShiftPool,
  resolveJobColorsForShift,
  resolveJobTimesForShift,
} from "@/lib/job-placement";
import { isRegularStaffSystemJob } from "@/lib/system-jobs";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import { EmptyState } from "@/components/EmptyState";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { EditorActionRow } from "@/components/ui/editor-action-row";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { NumberField } from "@/components/ui/number-field";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { pluralLabelNoun, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import { useMediaQuery, MOBILE } from "@/hooks";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const FIELD_TITLE_STYLE: React.CSSProperties = {
  fontSize: "var(--dg-type-field-title-size)",
  fontWeight: "var(--dg-type-field-title-weight)",
  color: "var(--dg-type-field-title-color)",
  letterSpacing: "var(--dg-type-field-title-letter-spacing)",
  lineHeight: "var(--dg-type-field-title-line-height)",
};

const CHECKBOX_LABEL_STYLE: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  fontSize: "var(--dg-fs-label)",
  color: "var(--dg-color-text-secondary)",
};

const FIELD_ROW_STYLE: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "112px 120px",
  alignItems: "center",
  gap: 10,
};

type CoverageDraft = {
  everyDay: boolean;
  values: number[];
  /** The most Auto-build schedules on any day; null for no limit. */
  maxStaff: number | null;
};

function largestMinimum(draft: CoverageDraft): number {
  return Math.max(0, ...draft.values);
}

/**
 * The maximum follows the minimum up, and goes when nothing is required,
 * so a draft never holds a maximum below its minimum or one nothing saves.
 */
function withConsistentMaximum(draft: CoverageDraft): CoverageDraft {
  if (draft.maxStaff == null) return draft;
  const minimum = largestMinimum(draft);
  if (minimum <= 0) return { ...draft, maxStaff: null };
  return draft.maxStaff < minimum ? { ...draft, maxStaff: minimum } : draft;
}

type CoverageOptionSection = {
  key: string;
  title: string;
  options: AssignableShiftOption[];
  sortOrder: number;
  isShiftless: boolean;
};

function requirementKey(
  focusAreaId: number,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): string {
  return `${focusAreaId}:${option.jobId}:${option.shiftId ?? "null"}`;
}

function requirementMatchesOption(
  requirement: CoverageRequirement,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): boolean {
  return (
    requirement.jobId === option.jobId &&
    (requirement.preferredShiftId ?? null) === (option.shiftId ?? null)
  );
}

function buildDraft(
  requirements: CoverageRequirement[],
  focusAreaId: number,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): CoverageDraft {
  const matching = requirements.filter(
    (requirement) =>
      requirement.focusAreaId === focusAreaId && requirementMatchesOption(requirement, option),
  );

  if (matching.length === 0) {
    return {
      everyDay: true,
      values: [0],
      maxStaff: null,
    };
  }

  // Every row of a requirement carries the same maximum.
  const maxStaff = matching[0].maxStaff ?? null;
  const everyDay = matching.find((requirement) => requirement.dayOfWeek == null);
  if (everyDay) {
    return {
      everyDay: true,
      values: [everyDay.minStaff],
      maxStaff,
    };
  }

  return {
    everyDay: false,
    values: Array.from(
      { length: 7 },
      (_, index) => matching.find((requirement) => requirement.dayOfWeek === index)?.minStaff ?? 0,
    ),
    maxStaff,
  };
}

function serializeDraft(draft: CoverageDraft): string {
  return JSON.stringify({
    everyDay: draft.everyDay,
    values: draft.values,
    maxStaff: draft.maxStaff,
  });
}

function serializeDrafts(drafts: Record<string, CoverageDraft>): string {
  return Object.keys(drafts)
    .sort()
    .map((key) => `${key}=${serializeDraft(drafts[key])}`)
    .join("|");
}

function CoveragePreview({ draft }: { draft: CoverageDraft }) {
  const numberStyle: React.CSSProperties = {
    color: "var(--dg-color-text-primary)",
    fontWeight: 700,
    fontSize: "var(--dg-fs-body-sm)",
    fontVariantNumeric: "tabular-nums",
    lineHeight: 1,
  };
  const labelStyle: React.CSSProperties = {
    color: "var(--dg-type-field-title-color)",
    fontSize: "var(--dg-type-field-title-size)",
    letterSpacing: "var(--dg-type-field-title-letter-spacing)",
    lineHeight: "var(--dg-type-field-title-line-height)",
    fontWeight: "var(--dg-type-field-title-weight)",
  };
  const emptyStyle: React.CSSProperties = {
    color: "var(--dg-color-text-faint)",
    fontStyle: "italic",
    fontSize: "var(--dg-fs-caption)",
  };

  const maximum =
    draft.maxStaff != null ? (
      <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
        <span style={labelStyle}>Max</span>
        <span style={numberStyle}>{draft.maxStaff}</span>
      </span>
    ) : null;

  if (draft.everyDay) {
    const value = draft.values[0] ?? 0;
    if (value <= 0) return <span style={emptyStyle}>No requirement</span>;
    return (
      <span
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          gap: "4px 12px",
          alignItems: "baseline",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
          <span style={labelStyle}>Every day</span>
          <span style={numberStyle}>{value}</span>
        </span>
        {maximum}
      </span>
    );
  }

  const activeDays = draft.values
    .map((value, index) => ({ value, index }))
    .filter((entry) => entry.value > 0);

  if (activeDays.length === 0) return <span style={emptyStyle}>No requirement</span>;

  return (
    <span
      style={{ display: "inline-flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "baseline" }}
    >
      {activeDays.map((entry) => (
        <span key={entry.index} style={{ display: "inline-flex", alignItems: "baseline", gap: 4 }}>
          <span style={labelStyle}>{DAY_NAMES[entry.index]}</span>
          <span style={numberStyle}>{entry.value}</span>
        </span>
      ))}
      {maximum}
    </span>
  );
}

function getCoverageSectionKey(option: AssignableShiftOption): string {
  return option.shiftId != null ? `shift:${option.shiftId}` : "shiftless";
}

function getCoverageSectionTitle(option: AssignableShiftOption): string {
  if (option.shiftId != null) {
    return option.shiftName ?? option.groupLabel;
  }

  return "General jobs";
}

function getCoverageRowTitle(option: AssignableShiftOption): string {
  if (option.isShiftOnly) {
    return option.shiftName ?? option.groupLabel;
  }

  return option.jobName;
}

function isCoverageTargetOption(option: AssignableShiftOption): boolean {
  return !option.isShiftless && (option.showJobOnGrid || option.isShiftOnly);
}

function buildCoverageOptions(args: {
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  orgRoles: NamedItem[];
  certifications: NamedItem[];
  shiftDisplayMode: ShiftDisplayMode;
}): AssignableShiftOption[] {
  const { focusAreas, shiftCategories, jobs, orgRoles, certifications, shiftDisplayMode } = args;
  const activeFocusAreas = focusAreas.filter((focusArea) => !focusArea.archivedAt);
  const activeShifts = shiftCategories.filter((shift) => !shift.archivedAt);
  const activeJobs = jobs.filter((job) => !job.archivedAt && !isRegularStaffSystemJob(job));
  const focusAreaNameById = new Map(
    activeFocusAreas.map((focusArea) => [focusArea.id, focusArea.name]),
  );
  const options: AssignableShiftOption[] = [];

  for (const job of activeJobs) {
    const assignmentMode = job.assignmentMode ?? "with_shift";

    if (assignmentMode !== "shiftless") {
      for (const shift of getJobPlacementShiftPool(job, activeShifts, activeFocusAreas)) {
        const colors = resolveJobColorsForShift(job, shift);
        const times = resolveJobTimesForShift(job, shift);
        const displayParts = buildShiftDisplayParts({
          shift,
          job,
          shiftDisplayMode,
        });

        options.push({
          id: `assignment:${shift.id}:${job.id}`,
          assignmentId: 0,
          shiftId: shift.id,
          jobId: job.id,
          focusAreaId: shift.focusAreaId ?? null,
          focusAreaName:
            shift.focusAreaId != null ? (focusAreaNameById.get(shift.focusAreaId) ?? null) : null,
          shiftName: shift.name,
          shiftAbbr: shift.abbr ?? null,
          jobName: job.name,
          jobAbbr: job.abbr,
          showJobOnGrid: displayParts.showJobOnGrid,
          isShiftless: displayParts.isShiftless,
          isShiftOnly: displayParts.isShiftOnly,
          primaryLabel: displayParts.primaryLabel,
          secondaryLabel: displayParts.secondaryLabel,
          groupLabel: shift.name,
          groupSortOrder: shift.sortOrder,
          sortOrder: shift.sortOrder * 1000 + job.sortOrder,
          qualificationRank: getQualificationSeniorityRank({ job, orgRoles, certifications }),
          color: colors.color,
          border: colors.border,
          text: colors.text,
          startTime: times.startTime,
          endTime: times.endTime,
        });
      }
    }

    if (assignmentMode !== "with_shift") {
      const colors = resolveJobColorsForShift(job, null);
      const times = resolveJobTimesForShift(job, null);
      const displayParts = buildShiftDisplayParts({
        shift: null,
        job,
        shiftDisplayMode,
      });

      options.push({
        id: `assignment:shiftless:${job.id}`,
        assignmentId: 0,
        shiftId: null,
        jobId: job.id,
        focusAreaId: null,
        focusAreaName: null,
        shiftName: null,
        shiftAbbr: null,
        jobName: job.name,
        jobAbbr: job.abbr,
        showJobOnGrid: displayParts.showJobOnGrid,
        isShiftless: displayParts.isShiftless,
        isShiftOnly: displayParts.isShiftOnly,
        primaryLabel: displayParts.primaryLabel,
        secondaryLabel: displayParts.secondaryLabel,
        groupLabel: "General",
        groupSortOrder: 1_000_000,
        sortOrder: 1_000_000 + job.sortOrder,
        qualificationRank: getQualificationSeniorityRank({ job, orgRoles, certifications }),
        color: colors.color,
        border: colors.border,
        text: colors.text,
        startTime: times.startTime,
        endTime: times.endTime,
      });
    }
  }

  return options.sort((left, right) => {
    const leftFocusArea = left.focusAreaName ?? "";
    const rightFocusArea = right.focusAreaName ?? "";
    if (leftFocusArea !== rightFocusArea) {
      return leftFocusArea.localeCompare(rightFocusArea);
    }
    if (left.groupSortOrder !== right.groupSortOrder) {
      return left.groupSortOrder - right.groupSortOrder;
    }
    if (left.groupLabel !== right.groupLabel) {
      return left.groupLabel.localeCompare(right.groupLabel);
    }
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }
    return left.primaryLabel.localeCompare(right.primaryLabel);
  });
}

function compareCoverageOptionsByQualificationSeniority(
  left: AssignableShiftOption,
  right: AssignableShiftOption,
): number {
  const leftRanked = left.qualificationRank != null;
  const rightRanked = right.qualificationRank != null;

  if (leftRanked !== rightRanked) {
    return leftRanked ? -1 : 1;
  }
  if (
    left.qualificationRank != null &&
    right.qualificationRank != null &&
    left.qualificationRank !== right.qualificationRank
  ) {
    return left.qualificationRank - right.qualificationRank;
  }
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }
  return left.jobName.localeCompare(right.jobName);
}

function CoverageOptionRow({
  option,
  draft,
  onDraftChange,
  canEdit,
  isLast,
  paused,
}: {
  option: AssignableShiftOption;
  draft: CoverageDraft;
  onDraftChange: (draft: CoverageDraft) => void;
  canEdit: boolean;
  isLast?: boolean;
  /** A shift without a job while they're turned off: it counts, and nobody new is scheduled on it. */
  paused?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = React.useId();
  const isMobile = useMediaQuery(MOBILE);
  const minimum = largestMinimum(draft);
  const change = (next: CoverageDraft) => onDraftChange(withConsistentMaximum(next));

  return (
    <div
      className="dg-list-row"
      style={{
        borderBottom: expanded || isLast ? "none" : "1px solid var(--dg-color-border-light)",
      }}
    >
      <Button
        type="button"
        className="dg-hover-row"
        aria-expanded={expanded}
        aria-controls={panelId}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 8px",
          borderRadius: "var(--dg-radius-md)",
          cursor: "pointer",
          transition: "background 0.15s",
          width: "100%",
          textAlign: "left",
          background: "transparent",
          border: "none",
        }}
        onClick={() => setExpanded((previous) => !previous)}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: "var(--dg-fs-label)",
              fontWeight: 700,
              color: "var(--dg-color-text-primary)",
            }}
          >
            {getCoverageRowTitle(option)}
          </div>
          <div style={{ marginTop: 4 }}>
            <CoveragePreview draft={draft} />
          </div>
          {paused && (
            <div className="dg-type-metadata" style={{ marginTop: 4 }}>
              Shifts without a job are off, so Auto-build won&apos;t fill this. It still counts
              toward coverage.
            </div>
          )}
        </div>
        <ChevronDown
          size={16}
          aria-hidden
          style={{
            flexShrink: 0,
            color: "var(--dg-color-text-faint)",
            transform: expanded ? "rotate(180deg)" : "none",
            transition: "transform var(--dg-duration-fast) ease",
          }}
        />
      </Button>

      {expanded && (
        <div
          id={panelId}
          style={{
            background: "var(--dg-color-surface-editor)",
            borderRadius: "var(--dg-radius-lg)",
            border: "1px solid var(--dg-color-border-light)",
            margin: "0 0 8px",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <label style={CHECKBOX_LABEL_STYLE}>
            <input
              type="checkbox"
              checked={draft.everyDay}
              onChange={(event) => {
                if (event.target.checked) {
                  change({
                    ...draft,
                    everyDay: true,
                    values: [
                      draft.everyDay
                        ? (draft.values[0] ?? 0)
                        : (draft.values[1] ?? draft.values[0] ?? 0),
                    ],
                  });
                  return;
                }
                change({
                  ...draft,
                  everyDay: false,
                  values: Array.from({ length: 7 }, () => draft.values[0] ?? 0),
                });
              }}
              disabled={!canEdit}
            />
            Same every day
          </label>

          {draft.everyDay ? (
            <div style={FIELD_ROW_STYLE}>
              <label htmlFor={`${panelId}-min-staff`} style={FIELD_TITLE_STYLE}>
                Minimum Staff
              </label>
              <NumberField
                id={`${panelId}-min-staff`}
                min={0}
                max={999}
                emptyValue={0}
                value={draft.values[0] ?? 0}
                onChange={(value) => change({ ...draft, values: [value] })}
                disabled={!canEdit}
              />
            </div>
          ) : (
            <fieldset style={{ border: "none", margin: 0, padding: 0, minWidth: 0 }}>
              <legend style={{ ...FIELD_TITLE_STYLE, padding: 0, marginBottom: 8 }}>
                Minimum Staff
              </legend>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile
                    ? "repeat(2, minmax(0, 1fr))"
                    : "repeat(7, minmax(0, 1fr))",
                  gap: 8,
                }}
              >
                {DAY_NAMES.map((day, index) => (
                  <label
                    key={`${option.id}-${day}`}
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                  >
                    <span style={FIELD_TITLE_STYLE}>{day}</span>
                    <NumberField
                      min={0}
                      max={999}
                      emptyValue={0}
                      value={draft.values[index] ?? 0}
                      onChange={(value) => {
                        const nextValues = [...draft.values];
                        nextValues[index] = value;
                        change({ ...draft, values: nextValues });
                      }}
                      disabled={!canEdit}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {minimum > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={CHECKBOX_LABEL_STYLE}>
                  <input
                    type="checkbox"
                    checked={draft.maxStaff != null}
                    onChange={(event) =>
                      change({ ...draft, maxStaff: event.target.checked ? minimum : null })
                    }
                    aria-describedby={`${panelId}-max-help`}
                    disabled={!canEdit}
                  />
                  Set a maximum
                </label>
                <div
                  id={`${panelId}-max-help`}
                  style={{
                    paddingLeft: 24,
                    fontSize: "var(--dg-fs-caption)",
                    color: "var(--dg-color-text-secondary)",
                  }}
                >
                  Auto-build never schedules more than this
                  {draft.everyDay ? "" : " on any day"}. You can still add more by hand.
                </div>
              </div>
              {draft.maxStaff != null && (
                <div style={FIELD_ROW_STYLE}>
                  <label htmlFor={`${panelId}-max-staff`} style={FIELD_TITLE_STYLE}>
                    Maximum Staff
                  </label>
                  <NumberField
                    id={`${panelId}-max-staff`}
                    min={minimum}
                    max={999}
                    value={draft.maxStaff}
                    onChange={(value) => change({ ...draft, maxStaff: value })}
                    disabled={!canEdit}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FocusAreaCoverageCard({
  orgId,
  focusArea,
  sections,
  requirements,
  canEdit,
  onBatchSaved,
  shiftsWithoutJobOff,
}: {
  orgId: string;
  focusArea: FocusArea;
  sections: CoverageOptionSection[];
  requirements: CoverageRequirement[];
  canEdit: boolean;
  onBatchSaved: (requirements: CoverageRequirement[]) => void;
  shiftsWithoutJobOff: boolean;
}) {
  const [saving, setSaving] = useState(false);
  // Edits whose save failed, kept through the resync that the saved ones cause.
  const [unsavedDrafts, setUnsavedDrafts] = useState<Record<string, CoverageDraft>>({});

  const initialDrafts = useMemo(() => {
    const map: Record<string, CoverageDraft> = {};
    for (const section of sections) {
      for (const option of section.options) {
        map[requirementKey(focusArea.id, option)] = buildDraft(requirements, focusArea.id, option);
      }
    }
    return map;
  }, [sections, requirements, focusArea.id]);
  const initialKey = useMemo(() => serializeDrafts(initialDrafts), [initialDrafts]);

  const [drafts, setDrafts] = useState<Record<string, CoverageDraft>>(initialDrafts);
  const [baselineKey, setBaselineKey] = useState(initialKey);

  // Sync drafts to the saved baseline when it changes (after a save, or an
  // external update). Render-time adjustment per React guidance, not an effect.
  if (initialKey !== baselineKey) {
    setDrafts({ ...initialDrafts, ...unsavedDrafts });
    setBaselineKey(initialKey);
    setUnsavedDrafts({});
  }

  const isDirty = serializeDrafts(drafts) !== initialKey;

  // The sidebar is one click away and this panel is a route away from being
  // unmounted, so navigating is the way these edits get lost.
  useNavigationGuard(`coverage:${focusArea.id}`, { isDirty: () => isDirty });

  const draftFor = (option: AssignableShiftOption): CoverageDraft =>
    drafts[requirementKey(focusArea.id, option)] ??
    initialDrafts[requirementKey(focusArea.id, option)];

  const handleDiscard = () => setDrafts(initialDrafts);

  const handleSave = async () => {
    setSaving(true);
    try {
      const allOptions = sections.flatMap((section) => section.options);
      const dirtyOptions = allOptions.filter((option) => {
        const key = requirementKey(focusArea.id, option);
        return serializeDraft(draftFor(option)) !== serializeDraft(initialDrafts[key]);
      });

      if (dirtyOptions.length === 0) return;

      const { items, results } = await saveCoverageRequirementsBatch(
        orgId,
        dirtyOptions.map((option) => {
          const draft = draftFor(option);
          const { maxStaff } = draft;
          return {
            focusAreaId: focusArea.id,
            jobId: option.jobId,
            preferredShiftId: option.shiftId ?? null,
            requirements: draft.everyDay
              ? [{ dayOfWeek: null, minStaff: draft.values[0] ?? 0, maxStaff }]
              : draft.values.map((value, index) => ({
                  dayOfWeek: index,
                  minStaff: value,
                  maxStaff,
                })),
          };
        }),
      );

      const failedOptions = dirtyOptions.filter((_, index) => !results[index]?.ok);
      setUnsavedDrafts(
        Object.fromEntries(
          failedOptions.map((option) => [requirementKey(focusArea.id, option), draftFor(option)]),
        ),
      );
      onBatchSaved(items);
      if (failedOptions.length > 0) {
        toast.error(
          changeFailedMessage(
            `We couldn't save ${failedOptions.length} of ${dirtyOptions.length} coverage requirements. Try again.`,
          ),
        );
        return;
      }
      toast.success(
        dirtyOptions.length > 1 ? "Coverage requirements saved" : "Coverage requirement saved",
      );
    } catch (error) {
      Sentry.captureException(error);
      toast.error(changeFailedMessage("We couldn't save the coverage requirements. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        background: "var(--dg-color-surface)",
        borderRadius: "var(--dg-radius-md)",
        border: "1px solid var(--dg-color-border)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid var(--dg-color-border-light)",
          fontWeight: 700,
          fontSize: "var(--dg-fs-label)",
          color: "var(--dg-color-text-secondary)",
        }}
      >
        {focusArea.name}
      </div>

      {sections.length === 0 ? (
        <EmptyState
          size="compact"
          title="No coverage targets yet"
          description={`Create shifts or scheduled jobs for ${focusArea.name} before adding coverage.`}
          style={{ margin: "12px 16px" }}
        />
      ) : (
        <>
          <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
            {sections.map((section) => (
              <div
                key={`${focusArea.id}-${section.key}`}
                style={{
                  border: "1px solid var(--dg-color-border-light)",
                  borderRadius: "var(--dg-radius-lg)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "10px 12px",
                    borderBottom: "1px solid var(--dg-color-border-light)",
                  }}
                >
                  <div className="dg-type-content-group-heading">{section.title}</div>
                </div>
                <div style={{ padding: "0 12px" }}>
                  {section.options.map((option, optionIndex) => (
                    <CoverageOptionRow
                      key={`${focusArea.id}-${requirementKey(focusArea.id, option)}`}
                      option={option}
                      draft={draftFor(option)}
                      onDraftChange={(next) =>
                        setDrafts((previous) => ({
                          ...previous,
                          [requirementKey(focusArea.id, option)]: next,
                        }))
                      }
                      canEdit={canEdit}
                      isLast={optionIndex === section.options.length - 1}
                      paused={shiftsWithoutJobOff && option.isShiftOnly}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <EditorActionRow
            className="dg-footer-bar [--dg-footer-bar-px:16px]"
            floating={isDirty || saving}
            secondaryAction={
              isDirty ? (
                <Button
                  onClick={handleDiscard}
                  disabled={saving}
                  className="dg-btn dg-btn-secondary dg-btn-sm"
                >
                  {EDITOR_ACTION_LABELS.discard}
                </Button>
              ) : null
            }
            primaryAction={
              <Button
                onClick={handleSave}
                disabled={saving || !canEdit || !isDirty}
                className="dg-btn dg-btn-primary dg-btn-sm"
              >
                <ButtonLoading loading={saving}>{EDITOR_ACTION_LABELS.save}</ButtonLoading>
              </Button>
            }
          />
        </>
      )}
    </div>
  );
}

export default function CoverageRequirementsSettings({
  orgId,
  focusAreas,
  shiftCategories,
  jobs,
  orgRoles = [],
  certifications = [],
  coverageRequirements,
  onCoverageRequirementsChange,
  canEdit,
  defaultShiftEnabled = true,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
}: {
  orgId: string;
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  orgRoles?: NamedItem[];
  certifications?: NamedItem[];
  coverageRequirements: CoverageRequirement[];
  onCoverageRequirementsChange: (reqs: CoverageRequirement[]) => void;
  canEdit: boolean;
  defaultShiftEnabled?: boolean;
  focusAreaLabel?: string;
}) {
  const focusAreasTerm = pluralLabelNoun(focusAreaLabel);
  const activeFocusAreas = focusAreas.filter((focusArea) => !focusArea.archivedAt);
  const assignableOptions = useMemo(
    () =>
      buildCoverageOptions({
        shiftCategories,
        jobs,
        focusAreas,
        orgRoles,
        certifications,
        shiftDisplayMode: "name",
      }),
    [certifications, focusAreas, jobs, orgRoles, shiftCategories],
  );
  // With shifts without a job turned off, one keeps its row only while it has
  // a requirement, which still counts and can be set to 0.
  const coverageOptions = useMemo(
    () =>
      assignableOptions.filter(
        (option) =>
          isCoverageTargetOption(option) &&
          (defaultShiftEnabled ||
            !option.isShiftOnly ||
            coverageRequirements.some(
              (requirement) =>
                requirement.focusAreaId === option.focusAreaId &&
                requirementMatchesOption(requirement, option),
            )),
      ),
    [assignableOptions, coverageRequirements, defaultShiftEnabled],
  );

  const sectionsByFocusArea = useMemo(() => {
    return new Map(
      activeFocusAreas.map((focusArea) => {
        const localOptions = coverageOptions.filter(
          (option) => option.focusAreaId === focusArea.id,
        );
        const sections = localOptions.reduce<Map<string, CoverageOptionSection>>(
          (accumulator, option) => {
            const key = getCoverageSectionKey(option);
            const existing = accumulator.get(key);
            if (existing) {
              existing.options.push(option);
              return accumulator;
            }

            accumulator.set(key, {
              key,
              title: getCoverageSectionTitle(option),
              options: [option],
              sortOrder: option.groupSortOrder,
              isShiftless: option.isShiftless,
            });
            return accumulator;
          },
          new Map(),
        );

        return [
          focusArea.id,
          Array.from(sections.values())
            .map((section) => ({
              ...section,
              options: [...section.options].sort(compareCoverageOptionsByQualificationSeniority),
            }))
            .sort((left, right) => {
              if (left.sortOrder !== right.sortOrder) {
                return left.sortOrder - right.sortOrder;
              }
              return left.title.localeCompare(right.title);
            }),
        ];
      }),
    );
  }, [activeFocusAreas, coverageOptions]);

  const handleBatchSaved = (requirements: CoverageRequirement[]) => {
    onCoverageRequirementsChange(requirements);
  };

  if (activeFocusAreas.length === 0 || coverageOptions.length === 0) {
    return (
      <EmptyState
        size="compact"
        title={
          activeFocusAreas.length === 0 ? `No ${focusAreasTerm} yet` : "No coverage targets yet"
        }
        description={
          activeFocusAreas.length === 0
            ? `Create ${focusAreasTerm} first, then set coverage for each.`
            : "Create shifts or scheduled jobs first, then set how many people each needs."
        }
      />
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {activeFocusAreas.map((focusArea) => (
        <FocusAreaCoverageCard
          key={focusArea.id}
          orgId={orgId}
          focusArea={focusArea}
          sections={sectionsByFocusArea.get(focusArea.id) ?? []}
          requirements={coverageRequirements}
          canEdit={canEdit}
          onBatchSaved={handleBatchSaved}
          shiftsWithoutJobOff={!defaultShiftEnabled}
        />
      ))}
    </div>
  );
}
