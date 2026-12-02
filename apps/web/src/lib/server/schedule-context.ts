import { orgDb } from "@/lib/db/org-db";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  DbAbsenceType,
  DbFocusArea,
  DbJobDefinition,
  DbShiftCategory,
} from "@dubgrid/db-types";
import { buildScheduleAssignmentOptions } from "@/lib/assignable-shifts";
import {
  rowToAbsenceType,
  rowToFocusArea,
  rowToJobDefinition,
  rowToShiftCategory,
} from "@/lib/db/mappers";
import { ABSENCE_TYPE_COLS, FOCUS_AREA_COLS, JOB_COLS, SHIFT_CATEGORY_COLS } from "@/lib/db/shared";
import { buildShiftChangeResolvers } from "@/lib/shift-change-web";

/** An organization's focus areas, shifts, jobs and every assignment, archived included. */
export async function fetchAssignmentContext(serviceClient: SupabaseClient, orgId: string) {
  const [focusAreaResult, shiftCategoryResult, jobResult] = await Promise.all([
    orgDb(serviceClient, orgId)
      .query("focus_areas", (rows) => rows.select(FOCUS_AREA_COLS))
      .order("sort_order", { ascending: true }),
    orgDb(serviceClient, orgId)
      .query("shift_categories", (rows) => rows.select(SHIFT_CATEGORY_COLS))
      .order("sort_order", { ascending: true }),
    orgDb(serviceClient, orgId)
      .query("jobs", (rows) => rows.select(JOB_COLS))
      .order("sort_order", { ascending: true }),
  ]);

  if (focusAreaResult.error) {
    throw focusAreaResult.error;
  }
  if (shiftCategoryResult.error) {
    throw shiftCategoryResult.error;
  }
  if (jobResult.error) {
    throw jobResult.error;
  }

  const focusAreas = ((focusAreaResult.data ?? []) as DbFocusArea[]).map(rowToFocusArea);
  const shiftCategories = ((shiftCategoryResult.data ?? []) as DbShiftCategory[]).map(
    rowToShiftCategory,
  );
  const jobs = ((jobResult.data ?? []) as DbJobDefinition[]).map(rowToJobDefinition);

  return {
    assignments: buildScheduleAssignmentOptions({
      orgId,
      focusAreas,
      shiftCategories,
      jobs,
      includeArchived: true,
    }),
    shiftCategories,
    jobs,
    focusAreas,
  };
}

export type AssignmentContext = Awaited<ReturnType<typeof fetchAssignmentContext>>;

/** An organization's absence types, archived included. */
export async function fetchAbsenceTypes(serviceClient: SupabaseClient, orgId: string) {
  const { data, error } = await orgDb(serviceClient, orgId).query("absence_types", (rows) =>
    rows.select(ABSENCE_TYPE_COLS),
  );
  if (error) throw error;
  return ((data ?? []) as DbAbsenceType[]).map(rowToAbsenceType);
}

/** Shift-change name lookups from a context and absence types already read. */
export function shiftChangeResolversFrom(
  context: AssignmentContext,
  absenceTypes: ReturnType<typeof rowToAbsenceType>[],
): ShiftChangeResolvers {
  return buildShiftChangeResolvers({
    assignments: context.assignments,
    shiftCategories: context.shiftCategories,
    jobs: context.jobs,
    focusAreas: context.focusAreas,
    absenceTypes,
  });
}

/** Name lookups for describing shift changes, archived definitions included. */
export async function fetchShiftChangeResolvers(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<ShiftChangeResolvers> {
  const [context, absenceTypes] = await Promise.all([
    fetchAssignmentContext(serviceClient, orgId),
    fetchAbsenceTypes(serviceClient, orgId),
  ]);
  return shiftChangeResolversFrom(context, absenceTypes);
}
