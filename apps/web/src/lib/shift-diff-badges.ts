import {
  alignSegmentsToBefore,
  formatScheduleTimeValue,
  unclaimedBeforeIndices,
} from "@dubgrid/schedule-core";

export type ShiftDiffBorderKind = "new" | "modified" | null;

export type ShiftDiffBadgeKind = "new" | "modified" | "time";

export type ShiftDiffTimeRange = {
  start: string | null;
  end: string | null;
};

export type ShiftDiffState = {
  assignmentIds?: number[] | null;
  absenceTypeId?: number | null;
  /** A worked cell's absence for the rest of the day (item 45), its last pill. */
  restOfDayAbsenceTypeId?: number | null;
  timeRanges?: ShiftDiffTimeRange[] | null;
  isMentoredFlags?: boolean[] | null;
  /** Each pill's lasting shift key (item 65a), in pill order, where known. */
  shiftKeys?: Array<string | null | undefined> | null;
};

export type ShiftDiffBadgeDescriptor = {
  kind: ShiftDiffBadgeKind;
  text: string;
  detail: string;
};

export type ShiftPillDiffDescriptor = {
  borderKind: ShiftDiffBorderKind;
  badge: ShiftDiffBadgeDescriptor | null;
};

export type ShiftDiffDescriptorResult = {
  pillDiffs: ShiftPillDiffDescriptor[];
  cellBadge: ShiftDiffBadgeDescriptor | null;
  /** The rest-of-day absence pill's own diff (item 45); null when it did not change. */
  restOfDayDiff?: ShiftPillDiffDescriptor | null;
};

/**
 * A past day's published diff without its New marks: that a finished shift
 * was new means nothing to anyone, Admins included (owner, 2026-12-01).
 */
export function withoutNewMarks(result: ShiftDiffDescriptorResult): ShiftDiffDescriptorResult {
  const pill = (diff: ShiftPillDiffDescriptor): ShiftPillDiffDescriptor =>
    diff.borderKind === "new" || diff.badge?.kind === "new"
      ? { borderKind: null, badge: null }
      : diff;
  return {
    ...result,
    pillDiffs: result.pillDiffs.map(pill),
    cellBadge: result.cellBadge?.kind === "new" ? null : result.cellBadge,
    ...(result.restOfDayDiff ? { restOfDayDiff: pill(result.restOfDayDiff) } : {}),
  };
}

type BuildShiftDiffDescriptorsInput = {
  before: ShiftDiffState;
  after: ShiftDiffState;
  resolveAssignmentDefinitionLabel?: (assignmentId: number) => string;
  resolveAbsenceLabel?: (absenceTypeId: number) => string;
  beforeShiftLabels?: Array<string | null | undefined>;
  afterShiftLabels?: Array<string | null | undefined>;
};

function resolveDiffLabel(input: BuildShiftDiffDescriptorsInput, assignmentId: number): string {
  return input.resolveAssignmentDefinitionLabel?.(assignmentId) ?? "?";
}

function normalizeTimeValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim();
  if (normalized.length === 0) return null;
  return normalized.slice(0, 5);
}

function normalizeTimeRanges(
  timeRanges: ShiftDiffTimeRange[] | null | undefined,
  count: number,
): ShiftDiffTimeRange[] {
  return Array.from({ length: count }, (_, index) => {
    const range = timeRanges?.[index];
    return {
      start: normalizeTimeValue(range?.start),
      end: normalizeTimeValue(range?.end),
    };
  });
}

function normalizeBooleanFlags(flags: boolean[] | null | undefined, count: number): boolean[] {
  return Array.from({ length: count }, (_, index) => flags?.[index] ?? false);
}

function hasTimeRange(range: ShiftDiffTimeRange | undefined): boolean {
  return Boolean(range?.start || range?.end);
}

function formatTimeRange(range: ShiftDiffTimeRange | undefined): string {
  const start = normalizeTimeValue(range?.start);
  const end = normalizeTimeValue(range?.end);
  if (start && end) return `${formatScheduleTimeValue(start)} - ${formatScheduleTimeValue(end)}`;
  const one = start ?? end;
  return one ? formatScheduleTimeValue(one) : "";
}

function normalizeShiftLabelValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function resolveShiftLabelAtIndex(args: {
  assignmentIds: number[];
  shiftLabels?: Array<string | null | undefined>;
  index: number;
  resolveAssignmentDefinitionLabel: (assignmentId: number) => string;
}): string | null {
  const { assignmentIds, shiftLabels, index, resolveAssignmentDefinitionLabel } = args;
  const label = normalizeShiftLabelValue(shiftLabels?.[index]);
  if (label) return label;
  const assignmentId = assignmentIds[index];
  if (assignmentId == null) return null;
  return resolveAssignmentDefinitionLabel(assignmentId);
}

function resolveStateLabel(
  state: Required<Pick<ShiftDiffState, "assignmentIds" | "absenceTypeId">>,
  resolvers: Pick<
    BuildShiftDiffDescriptorsInput,
    "resolveAssignmentDefinitionLabel" | "resolveAbsenceLabel"
  >,
  shiftLabels?: Array<string | null | undefined>,
): string | null {
  if (state.absenceTypeId != null) {
    return resolvers.resolveAbsenceLabel?.(state.absenceTypeId) ?? "?";
  }
  const assignmentIds = state.assignmentIds ?? [];
  if (assignmentIds.length > 0) {
    return assignmentIds
      .map(
        (assignmentId, index) =>
          resolveShiftLabelAtIndex({
            assignmentIds,
            shiftLabels,
            index,
            resolveAssignmentDefinitionLabel:
              resolvers.resolveAssignmentDefinitionLabel ?? ((id) => id.toString()),
          }) ??
          resolvers.resolveAssignmentDefinitionLabel?.(assignmentId) ??
          assignmentId.toString(),
      )
      .join("/");
  }
  return null;
}

function buildTimeBadge(args: {
  before: ShiftDiffTimeRange | undefined;
  after: ShiftDiffTimeRange | undefined;
  label: string | null;
  includeLabel: boolean;
}): ShiftDiffBadgeDescriptor | null {
  const { before, after, label, includeLabel } = args;
  const hadTime = hasTimeRange(before);
  const hasTime = hasTimeRange(after);

  if (!hadTime && !hasTime) return null;

  const detailSuffix = includeLabel && label ? ` for ${label}` : "";
  const previousTime = formatTimeRange(before);
  const nextTime = formatTimeRange(after);

  if (!hadTime && hasTime) {
    return {
      kind: "time",
      text: "+ Time",
      detail: nextTime
        ? `Added custom time${detailSuffix} ${nextTime}.`
        : `Added custom time${detailSuffix}.`,
    };
  }

  if (hadTime && !hasTime) {
    return {
      kind: "time",
      // Bare "Time" is what a *changed* time says below, so a removal has to
      // carry its own sign or the two edits render identically and only the
      // tooltip tells them apart.
      text: "\u2212 Time",
      detail: `Removed custom time${detailSuffix}.`,
    };
  }

  if (
    normalizeTimeValue(before?.start) === normalizeTimeValue(after?.start) &&
    normalizeTimeValue(before?.end) === normalizeTimeValue(after?.end)
  ) {
    return null;
  }

  return {
    kind: "time",
    text: "Time",
    detail:
      previousTime && nextTime
        ? `Changed custom time${detailSuffix} ${previousTime} to ${nextTime}.`
        : `Updated custom time${detailSuffix}.`,
  };
}

function buildMentoredBadge(args: {
  wasMentored: boolean;
  isMentored: boolean;
  label: string | null;
  includeLabel: boolean;
}): ShiftDiffBadgeDescriptor | null {
  const { wasMentored, isMentored, label, includeLabel } = args;
  if (wasMentored === isMentored) return null;

  const detailSuffix = includeLabel && label ? ` for ${label}` : "";

  return isMentored
    ? {
        kind: "modified",
        text: "+ Mentored",
        detail: `Marked mentored${detailSuffix}.`,
      }
    : {
        kind: "modified",
        // A bare "Mentored" claims the opposite of what happened, on a pill
        // that has just lost its "M" — the sign is what makes it a removal.
        text: "\u2212 Mentored",
        detail: `Removed mentored${detailSuffix}.`,
      };
}

/**
 * Pills are keyed by assignment-definition id, and by each shift's lasting key
 * first where both sides have them; the shared aligner does the rest. A key
 * list that doesn't line up with its pills is left out.
 */
function alignPillsToBefore(
  before: number[],
  after: number[],
  beforeKeys?: ShiftDiffState["shiftKeys"],
  afterKeys?: ShiftDiffState["shiftKeys"],
): Array<number | null> {
  const pills = (ids: number[], keys: ShiftDiffState["shiftKeys"]) =>
    ids.map((id, index) => ({
      id,
      key: keys && keys.length === ids.length ? (keys[index] ?? null) : null,
    }));
  return alignSegmentsToBefore(
    pills(before, beforeKeys),
    pills(after, afterKeys),
    (pill) => pill.id,
    (pill) => pill.key,
  );
}

function buildNewShiftBadge(label: string): ShiftDiffBadgeDescriptor {
  return {
    kind: "new",
    text: "New",
    detail: isUnknownDiffLabel(label) ? "Added a shift." : `Added ${label}.`,
  };
}

function buildReplacementBadge(label: string): ShiftDiffBadgeDescriptor {
  return {
    kind: "modified",
    // The old value belongs in the detail, not the compact status chip. Do
    // not leak a storage fallback such as "?" to someone reading the grid.
    text: "Edited",
    detail: isUnknownDiffLabel(label) ? "Replaced a previous assignment." : `Was ${label}.`,
  };
}

function isUnknownDiffLabel(label: string | null | undefined): boolean {
  return !label || label === "?" || label.startsWith("?");
}

export function expandDelimitedTimeRanges(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  count: number,
): ShiftDiffTimeRange[] {
  const startParts = (startTime ?? "").split("|");
  const endParts = (endTime ?? "").split("|");

  return Array.from({ length: count }, (_, index) => ({
    start: normalizeTimeValue(startParts[index]),
    end: normalizeTimeValue(endParts[index]),
  }));
}

export function buildShiftDiffDescriptors(
  input: BuildShiftDiffDescriptorsInput,
): ShiftDiffDescriptorResult {
  const result = buildShiftOnlyDiffDescriptors(input);
  const before = input.before.restOfDayAbsenceTypeId ?? null;
  const after = input.after.restOfDayAbsenceTypeId ?? null;
  if (before === after) return { ...result, restOfDayDiff: null };

  const label = (id: number) => input.resolveAbsenceLabel?.(id) ?? "an absence";
  if (after == null) {
    // No pill is left to carry the change, so the cell says what went, as
    // "Changed" like a removed segment, which keeps the marker on the cell
    // while its shifts survive.
    const detail = `Removed ${label(before!)} for part of the day.`;
    return {
      ...result,
      restOfDayDiff: null,
      cellBadge: result.cellBadge
        ? { ...result.cellBadge, detail: `${result.cellBadge.detail} ${detail}` }
        : { kind: "modified", text: "Changed", detail },
    };
  }
  return {
    ...result,
    restOfDayDiff:
      before == null
        ? {
            borderKind: "new",
            badge: {
              kind: "new",
              text: "New",
              detail: `Added ${label(after)} for part of the day.`,
            },
          }
        : {
            borderKind: "modified",
            badge: { kind: "modified", text: "Edited", detail: `Was ${label(before)}.` },
          },
  };
}

function buildShiftOnlyDiffDescriptors(
  input: BuildShiftDiffDescriptorsInput,
): ShiftDiffDescriptorResult {
  const beforeAssignmentDefinitionIds = [...(input.before.assignmentIds ?? [])];
  const afterAssignmentDefinitionIds = [...(input.after.assignmentIds ?? [])];
  const beforeAbsenceTypeId = input.before.absenceTypeId ?? null;
  const afterAbsenceTypeId = input.after.absenceTypeId ?? null;
  const beforeTimeRanges = normalizeTimeRanges(
    input.before.timeRanges,
    beforeAssignmentDefinitionIds.length,
  );
  const afterTimeRanges = normalizeTimeRanges(
    input.after.timeRanges,
    afterAssignmentDefinitionIds.length,
  );
  const beforeIsMentoredFlags = normalizeBooleanFlags(
    input.before.isMentoredFlags,
    beforeAssignmentDefinitionIds.length,
  );
  const afterIsMentoredFlags = normalizeBooleanFlags(
    input.after.isMentoredFlags,
    afterAssignmentDefinitionIds.length,
  );
  const hasBeforeContent = beforeAbsenceTypeId != null || beforeAssignmentDefinitionIds.length > 0;
  const hasAfterContent = afterAbsenceTypeId != null || afterAssignmentDefinitionIds.length > 0;
  const usesMultiplePills =
    Math.max(beforeAssignmentDefinitionIds.length, afterAssignmentDefinitionIds.length) > 1;

  const pillAlignment = alignPillsToBefore(
    beforeAssignmentDefinitionIds,
    afterAssignmentDefinitionIds,
    input.before.shiftKeys,
    input.after.shiftKeys,
  );

  const pillDiffs = afterAssignmentDefinitionIds.map<ShiftPillDiffDescriptor>(
    (afterAssignmentDefinitionId, pillIndex) => {
      const afterLabel =
        resolveShiftLabelAtIndex({
          assignmentIds: afterAssignmentDefinitionIds,
          shiftLabels: input.afterShiftLabels,
          index: pillIndex,
          resolveAssignmentDefinitionLabel: (assignmentId) => resolveDiffLabel(input, assignmentId),
        }) ?? resolveDiffLabel(input, afterAssignmentDefinitionId);

      if (beforeAbsenceTypeId != null) {
        if (pillIndex === 0) {
          return {
            borderKind: "modified",
            badge: buildReplacementBadge(input.resolveAbsenceLabel?.(beforeAbsenceTypeId) ?? "?"),
          };
        }

        return {
          borderKind: "new",
          badge: buildNewShiftBadge(afterLabel),
        };
      }

      const beforeIndex = pillAlignment[pillIndex];
      const beforeAssignmentDefinitionId =
        beforeIndex != null ? beforeAssignmentDefinitionIds[beforeIndex] : undefined;
      if (beforeIndex == null || beforeAssignmentDefinitionId == null) {
        return {
          borderKind: "new",
          badge: buildNewShiftBadge(afterLabel),
        };
      }

      if (beforeAssignmentDefinitionId !== afterAssignmentDefinitionId) {
        return {
          borderKind: "modified",
          badge: buildReplacementBadge(
            resolveShiftLabelAtIndex({
              assignmentIds: beforeAssignmentDefinitionIds,
              shiftLabels: input.beforeShiftLabels,
              index: beforeIndex,
              resolveAssignmentDefinitionLabel: (assignmentId) =>
                resolveDiffLabel(input, assignmentId),
            }) ?? resolveDiffLabel(input, beforeAssignmentDefinitionId),
          ),
        };
      }

      const timeBadge = buildTimeBadge({
        before: beforeTimeRanges[beforeIndex],
        after: afterTimeRanges[pillIndex],
        label: afterLabel,
        includeLabel: usesMultiplePills,
      });
      const mentoredBadge = buildMentoredBadge({
        wasMentored: beforeIsMentoredFlags[beforeIndex],
        isMentored: afterIsMentoredFlags[pillIndex],
        label: afterLabel,
        includeLabel: usesMultiplePills,
      });
      // A cell's shifts sit in start-time order, so one that only moved slot
      // because another's time changed (or another went) is unchanged.
      // A pill shows one badge. When the time and the mentored flag both
      // changed, the time keeps the label and the tooltip carries both, rather
      // than one of the two edits going unmentioned anywhere.
      const badge =
        timeBadge && mentoredBadge
          ? { ...timeBadge, detail: `${timeBadge.detail} ${mentoredBadge.detail}` }
          : (timeBadge ?? mentoredBadge);

      return {
        borderKind: badge ? "modified" : null,
        badge,
      };
    },
  );

  if (!hasAfterContent) {
    return {
      pillDiffs,
      cellBadge: null,
    };
  }

  if (afterAbsenceTypeId != null) {
    const beforeLabel = resolveStateLabel(
      {
        assignmentIds: beforeAssignmentDefinitionIds,
        absenceTypeId: beforeAbsenceTypeId,
      },
      {
        ...input,
        resolveAssignmentDefinitionLabel: (assignmentId) => resolveDiffLabel(input, assignmentId),
      },
      input.beforeShiftLabels,
    );

    if (!hasBeforeContent || !beforeLabel) {
      return {
        pillDiffs,
        cellBadge: {
          kind: "new",
          text: "New",
          detail: input.resolveAbsenceLabel?.(afterAbsenceTypeId)
            ? `Added ${input.resolveAbsenceLabel(afterAbsenceTypeId)}.`
            : "Added an absence.",
        },
      };
    }

    if (beforeAbsenceTypeId === afterAbsenceTypeId) {
      return {
        pillDiffs,
        cellBadge: null,
      };
    }

    return {
      pillDiffs,
      cellBadge: buildReplacementBadge(beforeLabel),
    };
  }

  const afterLabel = resolveStateLabel(
    {
      assignmentIds: afterAssignmentDefinitionIds,
      absenceTypeId: afterAbsenceTypeId,
    },
    {
      ...input,
      resolveAssignmentDefinitionLabel: (assignmentId) => resolveDiffLabel(input, assignmentId),
    },
    input.afterShiftLabels,
  );

  if (!hasBeforeContent) {
    return {
      pillDiffs,
      cellBadge: {
        kind: "new",
        text: "New",
        detail: `Added ${afterLabel ?? "shift"}.`,
      },
    };
  }

  const visibleActions = pillDiffs.flatMap((pillDiff) => (pillDiff.badge ? [pillDiff.badge] : []));
  const nonNewActions = visibleActions.filter((action) => action.kind !== "new");
  const removedDetails: string[] = [];

  if (
    beforeAbsenceTypeId == null &&
    beforeAssignmentDefinitionIds.length > afterAssignmentDefinitionIds.length
  ) {
    for (const index of unclaimedBeforeIndices(
      pillAlignment,
      beforeAssignmentDefinitionIds.length,
    )) {
      const removedLabel =
        resolveShiftLabelAtIndex({
          assignmentIds: beforeAssignmentDefinitionIds,
          shiftLabels: input.beforeShiftLabels,
          index,
          resolveAssignmentDefinitionLabel: (assignmentId) => resolveDiffLabel(input, assignmentId),
        }) ?? resolveDiffLabel(input, beforeAssignmentDefinitionIds[index]!);
      removedDetails.push(
        isUnknownDiffLabel(removedLabel)
          ? "A previous assignment was deleted."
          : `Was ${removedLabel}.`,
      );
    }
  }

  if (visibleActions.length === 0 && removedDetails.length === 0) {
    return {
      pillDiffs,
      cellBadge: null,
    };
  }

  // A removed segment has no after-side pill to carry its own marker. It is a
  // deletion, not an edit to the surviving sibling, so give the cell a
  // cell-level edit marker and name the former segment in its detail. The grid
  // deliberately renders this compact marker as "Edited" like every other
  // published change.
  if (removedDetails.length > 0) {
    return {
      pillDiffs,
      cellBadge: {
        kind: "modified",
        text: "Changed",
        detail: [...removedDetails, ...visibleActions.map((action) => action.detail)].join(" "),
      },
    };
  }

  if (
    nonNewActions.length === 1 &&
    visibleActions.length > nonNewActions.length &&
    removedDetails.length === 0
  ) {
    return {
      pillDiffs,
      cellBadge: {
        ...nonNewActions[0],
        detail: visibleActions.map((action) => action.detail).join(" "),
      },
    };
  }

  if (visibleActions.length === 1 && removedDetails.length === 0) {
    return {
      pillDiffs,
      cellBadge: visibleActions[0],
    };
  }

  return {
    pillDiffs,
    cellBadge: {
      kind: "modified",
      text: "Changed",
      detail: [...visibleActions.map((action) => action.detail), ...removedDetails].join(" "),
    },
  };
}

/**
 * The mark a published change carries when the organization hides what
 * changed from this viewer (item 46f): New or Changed, saying nothing about
 * the earlier shift. A removal is the deleted pill's own mark.
 */
export function hiddenPublishDiffDescriptors(
  kind: "new" | "modified",
  pillCount: number,
): ShiftDiffDescriptorResult {
  if (kind === "new") {
    const badge: ShiftDiffBadgeDescriptor = {
      kind: "new",
      text: "New",
      detail: "Added since the last publish.",
    };
    return {
      pillDiffs: Array.from({ length: pillCount }, () => ({ borderKind: "new" as const, badge })),
      cellBadge: badge,
    };
  }
  return {
    pillDiffs: [],
    cellBadge: { kind: "modified", text: "Changed", detail: "Changed since the last publish." },
  };
}
