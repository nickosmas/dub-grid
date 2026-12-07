import type { CoverageDatedNeedLike } from "@dubgrid/schedule-core";

/** A day's head count for an area, shift and job, as stored (migration 161). */
export interface DayStaffingNeed {
  focusAreaId: number;
  shiftId: number;
  jobId: number;
  /** YYYY-MM-DD. */
  date: string;
  /** What staff see; null until it is first published. */
  needed: number | null;
  /** An editor's unpublished count; null with no draft change. */
  draftNeeded: number | null;
}

/** A row as `day_staffing_needs_in_range` returns it. */
export interface DbDayStaffingNeed {
  focus_area_id: number;
  shift_id: number;
  job_id: number;
  date: string;
  needed: number | null;
  draft_needed: number | null;
}

export function dayStaffingNeedFromRow(row: DbDayStaffingNeed): DayStaffingNeed {
  return {
    focusAreaId: row.focus_area_id,
    shiftId: row.shift_id,
    jobId: row.job_id,
    date: row.date,
    needed: row.needed,
    draftNeeded: row.draft_needed,
  };
}

function toCoverageNeed(need: DayStaffingNeed, count: number | null): CoverageDatedNeedLike[] {
  return count == null
    ? []
    : [
        {
          focusAreaId: need.focusAreaId,
          shiftId: need.shiftId,
          jobId: need.jobId,
          date: need.date,
          needed: count,
        },
      ];
}

/** The needs as staff see them: published counts only. */
export function publishedDatedNeeds(needs: readonly DayStaffingNeed[]): CoverageDatedNeedLike[] {
  return needs.flatMap((need) => toCoverageNeed(need, need.needed));
}

/** The needs as the draft holds them: an editor's change over what was published. */
export function draftDatedNeeds(needs: readonly DayStaffingNeed[]): CoverageDatedNeedLike[] {
  return needs.flatMap((need) => toCoverageNeed(need, need.draftNeeded ?? need.needed));
}

/** Whether any need has a change staff can't see yet. */
export function hasUnpublishedNeeds(needs: readonly DayStaffingNeed[]): boolean {
  return needs.some((need) => need.draftNeeded != null && need.draftNeeded !== (need.needed ?? 0));
}

/** What added open shifts change when a period publishes. */
export interface OpenShiftDraftCounts {
  /** Open shifts the draft adds beyond what staff see. */
  added: number;
  /** Open shifts the draft takes away. */
  removed: number;
  /** Needs that differ, each one change in the publish, as the database counts it. */
  changes: number;
}

/** The unpublished added open shifts between two dates (YYYY-MM-DD, inclusive). */
export function openShiftDraftCounts(
  needs: readonly DayStaffingNeed[],
  window: { startDateKey: string; endDateKey: string },
): OpenShiftDraftCounts {
  const counts: OpenShiftDraftCounts = { added: 0, removed: 0, changes: 0 };
  for (const need of needs) {
    if (need.date < window.startDateKey || need.date > window.endDateKey) continue;
    if (need.draftNeeded == null) continue;
    const delta = need.draftNeeded - (need.needed ?? 0);
    if (delta === 0) continue;
    counts.changes += 1;
    if (delta > 0) counts.added += delta;
    else counts.removed -= delta;
  }
  return counts;
}
