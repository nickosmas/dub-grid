import type { CoverageDatedNeedLike } from "@dubgrid/schedule-core";

/** A day's head count for an area, shift and job, as stored (migration 161). */
export interface DayStaffingNeed {
  focusAreaId: number;
  shiftId: number;
  jobId: number;
  /** YYYY-MM-DD. */
  date: string;
  /** What staff see. */
  needed: number | null;
  /** What it becomes once the day's drafts publish, for editors; null when the same. */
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

/** The needs as staff see them. */
export function publishedDatedNeeds(needs: readonly DayStaffingNeed[]): CoverageDatedNeedLike[] {
  return needs.flatMap((need) => toCoverageNeed(need, need.needed));
}

/** The needs against an editor's schedule, the people in its drafts counted in. */
export function draftDatedNeeds(needs: readonly DayStaffingNeed[]): CoverageDatedNeedLike[] {
  return needs.flatMap((need) => toCoverageNeed(need, need.draftNeeded ?? need.needed));
}
