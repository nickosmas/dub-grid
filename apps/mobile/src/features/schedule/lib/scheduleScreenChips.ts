import type {
  MobileScheduleEntry,
  MobileScheduleEntrySegment,
  MobileShiftRequest,
} from "@dubgrid/contracts";
import {
  mobileDarkenTone,
  mobileVisiblePillBorder,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  alignSegmentsToBefore,
  doScheduleEntrySegmentsShareShiftAndFocusArea,
  formatCompactScheduleDate,
  formatScheduleTimeRange,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryBaseTimeRange,
  getScheduleEntryCustomTimeRange,
  getMobileScheduleEntrySegmentFocusAreaName,
  getScheduleEntrySegmentTimeRange,
  getScheduleEntrySegments,
  getScheduleEntryTitle,
  getSplitShiftSegmentsForEntry,
  unclaimedBeforeIndices,
  type FeaturedMeScheduleSegment,
} from "./schedule";
import {
  getLocalDateTimeMinutes,
  getSegmentEndTime,
  getSegmentStartTime,
} from "./scheduleScreenHelpers";
import { type AvatarTone } from "@dubgrid/design-tokens";
import {
  callOffStretches,
  sortShiftmateEntries,
  type CallOffStretch,
} from "@dubgrid/schedule-core";

// Chip/label builders and me-hero segment matching for the schedule screen,
// extracted from ScheduleScreen.tsx. Pure functions only: theme colors come in
// as arguments (MobileColors / isDark), never from hooks.

type JobColorSource = {
  jobColor?: string | null;
  jobBorderColor?: string | null;
  jobTextColor?: string | null;
  isMentored?: boolean | null;
};

type JobChipKind = "job" | "general" | "absence";

type AbsenceColorSource = Pick<
  MobileScheduleEntry["presentation"],
  "shiftColor" | "shiftBorderColor" | "shiftTextColor"
>;

export function joinMetaParts(parts: Array<string | null | undefined>): string | null {
  const values = parts.filter(
    (part): part is string => typeof part === "string" && part.trim().length > 0,
  );

  return values.length > 0 ? values.join(" • ") : null;
}

export function getScheduleItemShiftName(item: FeaturedMeScheduleSegment["item"]): string {
  if (!item) {
    return "Nothing scheduled for you this week";
  }

  return item.segment.shiftName || getScheduleEntryTitle(item.entry);
}

function areScheduleSegmentsEqual(
  current: MobileScheduleEntrySegment,
  previous: MobileScheduleEntrySegment,
): boolean {
  return (
    current.shiftId === previous.shiftId &&
    current.jobId === previous.jobId &&
    current.label === previous.label &&
    current.shiftName === previous.shiftName &&
    current.jobName === previous.jobName &&
    current.startTime === previous.startTime &&
    current.endTime === previous.endTime &&
    current.focusAreaId === previous.focusAreaId &&
    current.displayFocusAreaName === previous.displayFocusAreaName &&
    current.isMentored === previous.isMentored
  );
}

/**
 * A cell-level change read for one of its segments. `previousSegment` is the
 * published segment this one continues (a `modified` cell only), and
 * `removedSegments` are the published segments no current segment continues,
 * carried by the first surviving one so a removal is still said somewhere.
 */
export type MobileScheduleSegmentChange = NonNullable<MobileScheduleEntry["change"]> & {
  previousSegment?: MobileScheduleEntrySegment | null;
  removedSegments?: MobileScheduleEntrySegment[];
};

/** An absence segment has no shift or job, so it only ever pairs by position. */
export function getScheduleSegmentAlignmentKey(segment: MobileScheduleEntrySegment): string | null {
  if (!("shiftId" in segment) && !("jobId" in segment)) {
    return null;
  }

  return `${segment.shiftId ?? "general"}:${segment.jobId ?? "none"}`;
}

function getPreviousPresentationSegments(
  previous: NonNullable<NonNullable<MobileScheduleEntry["change"]>["previousPresentation"]>,
): MobileScheduleEntrySegment[] {
  if (previous.segments.length > 0) {
    return previous.segments;
  }

  return [
    {
      label: previous.label,
      shiftName: previous.shiftName ?? previous.label,
      startTime: previous.startTime,
      endTime: previous.endTime,
      focusAreaId: previous.focusAreaId,
      displayFocusAreaName: previous.displayFocusAreaName,
    },
  ];
}

export function getScheduleEntrySegmentChange(
  entry: MobileScheduleEntry,
  segment: MobileScheduleEntrySegment,
): MobileScheduleSegmentChange | null {
  const change = entry.change;
  if (!change || change.kind !== "modified" || !change.previousPresentation) {
    return change;
  }

  // The single-segment accessor path builds a fresh object per call, so an
  // identity miss falls back to a content match.
  const currentSegments = getScheduleEntrySegments(entry);
  const identityIndex = currentSegments.indexOf(segment);
  const segmentIndex =
    identityIndex >= 0
      ? identityIndex
      : currentSegments.findIndex((candidate) => doScheduleSegmentsMatch(candidate, segment));
  if (segmentIndex < 0) {
    return change;
  }

  const previousSegments = getPreviousPresentationSegments(change.previousPresentation);
  const alignment = alignSegmentsToBefore(
    previousSegments,
    currentSegments,
    getScheduleSegmentAlignmentKey,
    (candidate) => candidate.shiftKey ?? null,
  );
  const previousIndex = alignment[segmentIndex];
  if (previousIndex == null) {
    // A segment added to a cell that was already published is an addition by
    // definition; the first-publication baseline rule does not apply.
    return { kind: "new", isNewAddition: true, previousPresentation: change.previousPresentation };
  }

  const previousSegment = previousSegments[previousIndex]!;
  const removedSegments = unclaimedBeforeIndices(alignment, previousSegments.length).map(
    (index) => previousSegments[index]!,
  );

  if (areScheduleSegmentsEqual(segment, previousSegment)) {
    const firstSurvivorIndex = alignment.findIndex((index) => index != null);
    return removedSegments.length > 0 && segmentIndex === firstSurvivorIndex
      ? { ...change, previousSegment: null, removedSegments }
      : null;
  }

  return {
    ...change,
    previousSegment,
    ...(removedSegments.length > 0 ? { removedSegments } : {}),
  };
}

export function getScheduleSegmentTitle(segment: MobileScheduleEntrySegment): string {
  return segment.shiftName?.trim() || segment.label?.trim() || "Shift";
}

/** `Day Shift · Skilled Nursing · 7:00 AM - 3:30 PM`, dropping what a segment lacks. */
export function summariseScheduleSegment(segment: MobileScheduleEntrySegment): string {
  const timeRange = formatScheduleTimeRange(segment.startTime, segment.endTime);
  const focusAreaName =
    segment.shiftId === null ? null : segment.displayFocusAreaName?.trim() || null;

  return [getScheduleSegmentTitle(segment), focusAreaName, timeRange]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" · ");
}

/**
 * One line per thing that changed in a published cell, for the detail
 * screen's history sheet: `Added Evening Shift`, `Night Shift was Day Shift ·
 * 7:00 AM - 3:30 PM`, `Removed Admin`. Empty when nothing user-facing changed.
 */
export function describeScheduleEntryChanges(entry: MobileScheduleEntry): string[] {
  const change = entry.change;
  if (!change) {
    return [];
  }

  const currentSegments = getScheduleEntrySegments(entry);
  // Two of the day's shifts can share a name across focus areas.
  const currentTitle = (segment: MobileScheduleEntrySegment) => {
    const title = getScheduleSegmentTitle(segment);
    const area = segment.shiftId === null ? null : segment.displayFocusAreaName?.trim();
    const shared = currentSegments.some(
      (other) => other !== segment && getScheduleSegmentTitle(other) === title,
    );
    return shared && area ? `${title} · ${area}` : title;
  };
  if (change.kind === "new") {
    return change.isNewAddition
      ? currentSegments.map((segment) => `Added ${currentTitle(segment)}`)
      : [];
  }
  if (change.kind === "deleted") {
    const previousSegments = change.previousPresentation
      ? getPreviousPresentationSegments(change.previousPresentation)
      : [];
    return previousSegments.map((segment) => `Removed ${summariseScheduleSegment(segment)}`);
  }

  const lines: string[] = [];
  for (const segment of currentSegments) {
    const segmentChange = getScheduleEntrySegmentChange(entry, segment);
    if (!segmentChange) continue;
    if (segmentChange.kind === "new") {
      lines.push(`Added ${currentTitle(segment)}`);
      continue;
    }
    if (segmentChange.previousSegment) {
      lines.push(
        `${currentTitle(segment)} was ${summariseScheduleSegment(segmentChange.previousSegment)}`,
      );
    }
    for (const removed of segmentChange.removedSegments ?? []) {
      lines.push(`Removed ${summariseScheduleSegment(removed)}`);
    }
  }
  return lines;
}

export function getScheduleItemJobName(item: FeaturedMeScheduleSegment["item"]): string | null {
  if (!item || getScheduleEntryAbsenceTypeId(item.entry) != null) {
    return null;
  }

  return item.segment.jobName ?? null;
}

export function getScheduleItemFocusArea(item: FeaturedMeScheduleSegment["item"]): string | null {
  if (
    !item ||
    getScheduleEntryAbsenceTypeId(item.entry) != null ||
    isGeneralShiftSegment(item.segment)
  ) {
    return null;
  }

  return getMobileScheduleEntrySegmentFocusAreaName(item.entry, item.segment);
}

export type JobChip = AvatarTone & {
  kind: JobChipKind;
  label: string;
  eyebrowLabel?: string | null;
  isMentored?: boolean;
};

export function readOptionalColor(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return value ?? null;
  }

  const trimmedValue = value.trim();
  if (trimmedValue.length === 0) {
    return null;
  }

  return trimmedValue.toLowerCase() === "transparent" ? null : trimmedValue;
}

export function readOptionalStyleColor(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return value ?? null;
  }

  const trimmedValue = value.trim();
  return trimmedValue.length > 0 ? trimmedValue : null;
}

export function normalizeScheduleLabel(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function buildAbsenceChip(
  mobileColors: MobileColors,
  isDark: boolean,
  label: string | null | undefined,
  colorSource?: AbsenceColorSource | null,
): JobChip | null {
  const trimmedLabel = label?.trim() ?? "";
  const absenceColor = readOptionalStyleColor(colorSource?.shiftColor);
  const absenceBorderColor = readOptionalStyleColor(colorSource?.shiftBorderColor);
  const absenceTextColor = readOptionalStyleColor(colorSource?.shiftTextColor);

  if (!trimmedLabel) {
    return null;
  }

  if (absenceColor) {
    return {
      kind: "absence",
      eyebrowLabel: "Absence",
      label: trimmedLabel,
      ...mobileDarkenTone(
        {
          backgroundColor: absenceColor,
          borderColor: mobileVisiblePillBorder(
            absenceBorderColor,
            absenceTextColor ?? mobileColors.textMuted,
          ),
          textColor: absenceTextColor ?? mobileColors.textMuted,
        },
        isDark,
      ),
    };
  }

  return {
    kind: "absence",
    eyebrowLabel: "Absence",
    label: trimmedLabel,
    backgroundColor: mobileColors.surfaceSecondary,
    borderColor: mobileColors.border,
    textColor: mobileColors.textMuted,
  };
}

/**
 * The chip for a worked cell's absence for the rest of the day (item 45),
 * shown after its shifts; null when the cell has none.
 */
export function buildRestOfDayAbsenceChip(
  mobileColors: MobileColors,
  isDark: boolean,
  entry:
    | { presentation?: Pick<MobileScheduleEntry["presentation"], "restOfDayAbsence"> | null }
    | null
    | undefined,
): JobChip | null {
  const absence = entry?.presentation?.restOfDayAbsence;
  if (!absence) return null;
  return buildAbsenceChip(mobileColors, isDark, absence.name || absence.label, {
    shiftColor: absence.color,
    shiftBorderColor: absence.borderColor,
    shiftTextColor: absence.textColor,
  });
}

type RestOfDayAbsenceEntry =
  | { presentation?: Pick<MobileScheduleEntry["presentation"], "restOfDayAbsence"> | null }
  | null
  | undefined;

/** The time a worked cell's absence covers (item 50), "11:00 AM - 3:00 PM"; null when untimed. */
export function restOfDayAbsenceTimeLabel(entry: RestOfDayAbsenceEntry): string | null {
  const absence = entry?.presentation?.restOfDayAbsence;
  return formatScheduleTimeRange(absence?.startTime ?? null, absence?.endTime ?? null);
}

/** The absence comes before the cell's shifts: they arrived late. */
export function restOfDayAbsenceComesFirst(entry: RestOfDayAbsenceEntry): boolean {
  return entry?.presentation?.restOfDayAbsence?.arrivedLate === true;
}

export function hasMentoredSegments(
  segments: ReadonlyArray<{ isMentored?: boolean | null }> | null | undefined,
): boolean {
  return segments?.some((segment) => segment.isMentored === true) ?? false;
}

export function buildGeneralShiftChip(
  mobileColors: MobileColors,
  isDark: boolean,
  label: string | null | undefined,
  colorSource?: JobColorSource | null,
): JobChip | null {
  const chip = buildJobChip(mobileColors, isDark, label, colorSource);

  if (!chip) {
    return null;
  }

  return {
    ...chip,
    kind: "general",
    eyebrowLabel: "General shift",
  };
}

export function isGeneralShiftSegment(
  segment: { shiftId?: number | null } | null | undefined,
): boolean {
  return (
    segment != null &&
    Object.prototype.hasOwnProperty.call(segment, "shiftId") &&
    segment.shiftId === null
  );
}

export function buildJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  label: string | null | undefined,
  colorSource?: JobColorSource | null,
): JobChip | null {
  const trimmedLabel = label?.trim() ?? "";
  const jobColor = readOptionalColor(colorSource?.jobColor);
  const jobBorderColor = readOptionalColor(colorSource?.jobBorderColor);
  const jobTextColor = readOptionalColor(colorSource?.jobTextColor);

  if (!trimmedLabel) {
    return null;
  }

  if (jobColor || jobBorderColor || jobTextColor) {
    return {
      kind: "job",
      label: trimmedLabel,
      ...mobileDarkenTone(
        {
          backgroundColor: jobColor ?? mobileColors.surfaceSecondary,
          borderColor: jobBorderColor ?? mobileColors.border,
          textColor: jobTextColor ?? mobileColors.textMuted,
        },
        isDark,
      ),
      isMentored: colorSource?.isMentored === true,
    };
  }

  const normalizedLabel = trimmedLabel.toLowerCase();
  const tone =
    normalizedLabel.includes("supervisor") ||
    normalizedLabel.includes("lead") ||
    normalizedLabel.includes("manager")
      ? mobileDarkenTone(
          {
            backgroundColor: "#FCE7F3",
            borderColor: "#FBCFE8",
            textColor: "#BE185D",
          },
          isDark,
        )
      : normalizedLabel.includes("mentor") || normalizedLabel.includes("trainer")
        ? {
            backgroundColor: mobileColors.warningSoft,
            borderColor: mobileColors.warningBorder,
            textColor: isDark ? mobileColors.warningText : "#B45309",
          }
        : normalizedLabel.includes("nurse") ||
            normalizedLabel.includes("rn") ||
            normalizedLabel.includes("lpn")
          ? mobileDarkenTone(
              {
                backgroundColor: "#ECFEFF",
                borderColor: "#A5F3FC",
                textColor: "#0E7490",
              },
              isDark,
            )
          : {
              backgroundColor: mobileColors.surfaceSecondary,
              borderColor: mobileColors.border,
              textColor: mobileColors.textMuted,
            };

  return {
    kind: "job",
    label: trimmedLabel,
    isMentored: colorSource?.isMentored === true,
    ...tone,
  };
}

export function getScheduleItemJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  item: FeaturedMeScheduleSegment["item"],
): JobChip | null {
  if (!item) {
    return null;
  }

  if (getScheduleEntryAbsenceTypeId(item.entry) != null) {
    return buildAbsenceChip(
      mobileColors,
      isDark,
      getScheduleItemShiftName(item),
      item.entry.presentation,
    );
  }

  if (isGeneralShiftSegment(item.segment)) {
    return buildGeneralShiftChip(
      mobileColors,
      isDark,
      getScheduleItemShiftName(item),
      item.segment,
    );
  }

  const jobName = getScheduleItemJobName(item);
  return buildJobChip(mobileColors, isDark, jobName, item.segment);
}

export function getSegmentJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  segment: MobileScheduleEntrySegment,
): JobChip | null {
  if (isGeneralShiftSegment(segment)) {
    return buildGeneralShiftChip(mobileColors, isDark, segment.shiftName ?? segment.label, segment);
  }

  return buildJobChip(mobileColors, isDark, segment.jobName ?? null, segment);
}

export function getScheduleItemTypeChip(
  mobileColors: MobileColors,
  isDark: boolean,
  item: FeaturedMeScheduleSegment["item"],
): JobChip | null {
  return getScheduleItemJobChip(mobileColors, isDark, item);
}

export function getVisibleScheduleItemTypeChip(
  mobileColors: MobileColors,
  isDark: boolean,
  item: FeaturedMeScheduleSegment["item"],
): JobChip | null {
  const typeChip = getScheduleItemTypeChip(mobileColors, isDark, item);

  if (!item || !typeChip) {
    return typeChip;
  }

  if (typeChip.kind !== "job") {
    return typeChip;
  }

  const chipLabel = normalizeScheduleLabel(typeChip.label);
  const shiftLabels = [
    getScheduleItemShiftName(item),
    item.segment.shiftName,
    item.segment.label,
    item.entry.presentation?.label,
  ].map(normalizeScheduleLabel);

  return chipLabel.length > 0 && shiftLabels.includes(chipLabel) ? null : typeChip;
}

export function shouldShowMePrimaryTitle(
  title: string | null | undefined,
  chip: JobChip | null,
): boolean {
  if (!chip?.eyebrowLabel) {
    return true;
  }

  return normalizeScheduleLabel(title) !== normalizeScheduleLabel(chip.label);
}

/** The item's hours; with `namesDays`, an overnight shift names both days. */
export function getScheduleItemTimeRange(
  item: FeaturedMeScheduleSegment["item"],
  options?: { namesDays?: boolean },
): string | null {
  if (!item) {
    return null;
  }

  const date = options?.namesDays ? item.entry.date : null;
  const segmentCount = getScheduleEntrySegments(item.entry).length;

  if (segmentCount <= 1) {
    return (
      getScheduleEntryCustomTimeRange(item.entry, options) ??
      getScheduleEntrySegmentTimeRange(item.segment, date) ??
      getScheduleEntryBaseTimeRange(item.entry, options)
    );
  }

  return (
    getScheduleEntrySegmentTimeRange(item.segment, date) ??
    getScheduleEntryBaseTimeRange(item.entry, options)
  );
}

export function doScheduleSegmentsMatch(
  left: MobileScheduleEntrySegment,
  right: MobileScheduleEntrySegment,
): boolean {
  return (
    left === right ||
    (left.shiftId === right.shiftId &&
      left.jobId === right.jobId &&
      left.shiftName === right.shiftName &&
      left.jobName === right.jobName &&
      left.startTime === right.startTime &&
      left.endTime === right.endTime)
  );
}

export function getMeHeroSupplementalSplitSegments(
  item: FeaturedMeScheduleSegment["item"],
  splitSegments: ReadonlyArray<MobileScheduleEntrySegment>,
  currentDate: string,
  currentTime: string,
): {
  segments: MobileScheduleEntrySegment[];
} {
  if (!item || splitSegments.length <= 1) {
    return { segments: [] };
  }

  const featuredSegmentIndex = splitSegments.findIndex((segment) =>
    doScheduleSegmentsMatch(segment, item.segment),
  );
  const hiddenSegmentIndex = featuredSegmentIndex >= 0 ? featuredSegmentIndex : 0;
  const segments: MobileScheduleEntrySegment[] = [];

  splitSegments.forEach((segment, index) => {
    if (index === hiddenSegmentIndex) {
      return;
    }

    if (isHeroSplitSegmentComplete(item.entry, segment, currentDate, currentTime)) {
      return;
    }

    segments.push(segment);
  });

  return { segments };
}

export function isHeroSplitSegmentComplete(
  entry: MobileScheduleEntry,
  segment: MobileScheduleEntrySegment,
  currentDate: string,
  currentTime: string,
): boolean {
  const segmentStartTime = getSegmentStartTime(segment);
  const segmentEndTime = getSegmentEndTime(segment);

  if (!segmentStartTime || !segmentEndTime) {
    return false;
  }

  const segmentStartMinutes = getLocalDateTimeMinutes(entry.date, segmentStartTime);
  const segmentEndMinutes = getLocalDateTimeMinutes(entry.date, segmentEndTime);
  const currentMinutes = getLocalDateTimeMinutes(currentDate, currentTime);

  if (segmentStartMinutes == null || segmentEndMinutes == null || currentMinutes == null) {
    return false;
  }

  const normalizedEndMinutes =
    segmentEndMinutes <= segmentStartMinutes ? segmentEndMinutes + 24 * 60 : segmentEndMinutes;

  return currentMinutes >= normalizedEndMinutes;
}

export function getScheduleSegmentMatchKey(segment: MobileScheduleEntrySegment): string | null {
  if (segment.shiftId != null) {
    return `shift:${segment.shiftId}`;
  }

  const title = segment.shiftName?.trim() || segment.label?.trim();
  return title
    ? `segment:${title}:${segment.startTime ?? "none"}:${segment.endTime ?? "none"}`
    : null;
}

export function entriesShareWorkedSegment(
  left: MobileScheduleEntry,
  rightEntry: MobileScheduleEntry,
  rightSegment: MobileScheduleEntrySegment,
  rightKey: string | null,
): boolean {
  if (!rightKey) {
    return false;
  }

  for (const segment of getScheduleEntrySegments(left)) {
    if (
      getScheduleSegmentMatchKey(segment) === rightKey &&
      doScheduleEntrySegmentsShareShiftAndFocusArea(rightEntry, rightSegment, left, segment)
    ) {
      return true;
    }
  }

  return false;
}

export function getMeHeroShiftmates(
  item: FeaturedMeScheduleSegment["item"],
  teamEntries: MobileScheduleEntry[],
): MobileScheduleEntry[] {
  if (
    !item ||
    getScheduleEntryAbsenceTypeId(item.entry) != null ||
    isGeneralShiftSegment(item.segment)
  ) {
    return [];
  }

  const featuredSegmentKey = getScheduleSegmentMatchKey(item.segment);
  const matchingEntries = teamEntries.filter(
    (entry) =>
      entry.date === item.date &&
      entry.employeeId !== item.entry.employeeId &&
      getScheduleEntryAbsenceTypeId(entry) == null &&
      entriesShareWorkedSegment(entry, item.entry, item.segment, featuredSegmentKey),
  );

  return sortShiftmateEntries(
    matchingEntries.filter(
      (entry, index, entries) =>
        entries.findIndex((candidate) => candidate.employeeId === entry.employeeId) === index,
    ),
  );
}

export function getRequestDateLabel(request: MobileShiftRequest): string {
  return formatCompactScheduleDate(request.requesterShiftDate);
}

/**
 * The stretches of a shift with an absence beside it (item 50): worked, then
 * the time the absence took, or the other way round when they arrived late.
 * Only the shift the absence meets gets them; null for any other.
 */
export function getSegmentCallOff(
  entry: MobileScheduleEntry,
  segment: MobileScheduleEntrySegment | null | undefined,
): CallOffStretch[] | null {
  const absence = entry.presentation?.restOfDayAbsence;
  if (!absence?.startTime || !absence.endTime) return null;
  const segments = getScheduleEntrySegments(entry);
  const meets = absence.arrivedLate ? segments[0] : segments[segments.length - 1];
  const target = segment ?? meets;
  if (!target || (meets && !doScheduleSegmentsMatch(meets, target))) return null;
  return callOffStretches(
    { startTime: getSegmentStartTime(target), endTime: getSegmentEndTime(target) },
    [
      {
        name: absence.name || absence.label || "Absence",
        startTime: absence.startTime,
        endTime: absence.endTime,
      },
    ],
  );
}
