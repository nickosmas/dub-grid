import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotePublishChangeState } from "@dubgrid/contracts";
import {
  countShiftsAddedToPublishedEntry,
  isWholeDayAbsenceEntry,
  type DraftBreakdown,
} from "@/lib/draft-utils";
import type { DbScheduleCell } from "@/lib/db/types";
import { fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";
import { getServiceClient } from "@/lib/supabase-service";
import { mapNormalizedScheduleCellRowToScheduleEntry } from "@/lib/schedule-cells";

export async function fetchScheduleDraftBreakdown(input: {
  orgId: string;
  startDate?: string;
  endDate?: string;
  updatedBy?: string;
  serviceClient?: SupabaseClient;
}): Promise<DraftBreakdown> {
  const serviceClient = input.serviceClient ?? getServiceClient();

  // Only cells holding a draft count, so the inner `drafts` embed keeps the
  // read to those (F-171); `snapshots` still brings the published side the
  // classification compares with. Both reads are paged: unpaged, they stopped
  // at PostgREST's 1,000 rows and the audit summary undercounted silently.
  const cellPage = (from: number, to: number) => {
    let query = orgDb(serviceClient, input.orgId)
      .query("schedule_cells", (rows) =>
        rows.select(
          "id, emp_id, date, org_id, version, series_id, from_recurring, created_by, updated_by, created_at, updated_at, drafts:schedule_cell_snapshots!inner(id, snapshot_kind), snapshots:schedule_cell_snapshots(id, cell_id, org_id, snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, created_at, updated_at, segments:schedule_cell_segments(id, snapshot_id, org_id, position, shift_id, job_id, is_mentored, shift_key, created_at, updated_at))",
        ),
      )
      .eq("drafts.snapshot_kind", "draft");
    if (input.startDate) query = query.gte("date", input.startDate);
    if (input.endDate) query = query.lte("date", input.endDate);
    if (input.updatedBy) query = query.eq("updated_by", input.updatedBy);
    return query.order("id").range(from, to) as unknown as PromiseLike<
      PagedQueryResult<DbScheduleCell>
    >;
  };

  const notePage = (from: number, to: number) => {
    let query = orgDb(serviceClient, input.orgId)
      .query("schedule_notes", (rows) => rows.select("id, status"))
      .in("status", ["draft", "draft_deleted"]);
    if (input.startDate) query = query.gte("date", input.startDate);
    if (input.endDate) query = query.lte("date", input.endDate);
    if (input.updatedBy) query = query.eq("updated_by", input.updatedBy);
    return query.order("id").range(from, to) as unknown as PromiseLike<
      PagedQueryResult<{ id: unknown; status: string }>
    >;
  };

  const [scheduleCellRows, noteRows] = await Promise.all([
    fetchAllRows(cellPage),
    fetchAllRows(notePage),
  ]);

  let newShifts = 0;
  let newAbsences = 0;
  let modifiedShifts = 0;
  let deletedShifts = 0;

  for (const row of scheduleCellRows) {
    const entry = mapNormalizedScheduleCellRowToScheduleEntry(row, {
      isScheduler: true,
      assignmentLabelMap: new Map<number, string>(),
      absenceTypeMap: new Map<number, string>(),
    });
    const kind = entry?.draftKind ?? null;
    if (kind === "new" && entry) {
      if (isWholeDayAbsenceEntry(entry)) newAbsences += 1;
      else newShifts += 1;
    }
    if (kind === "modified" && entry) {
      // Same rule as the banner: shifts added beside a published one are new.
      const added = countShiftsAddedToPublishedEntry(entry);
      if (added > 0) newShifts += added;
      else modifiedShifts += 1;
    }
    if (kind === "deleted") deletedShifts += 1;
  }

  let newNotes = 0;
  let deletedNotes = 0;
  for (const row of noteRows) {
    if (row.status === "draft") newNotes += 1;
    if (row.status === "draft_deleted") deletedNotes += 1;
  }

  return {
    newShifts,
    newAbsences,
    modifiedShifts,
    deletedShifts,
    newNotes,
    deletedNotes,
    totalChanges:
      newShifts + newAbsences + modifiedShifts + deletedShifts + newNotes + deletedNotes,
  };
}

/** The drafts no longer match the ones the publisher reviewed; nothing was published. */
export class DraftsChangedSinceReviewError extends Error {
  constructor() {
    super("Schedule drafts changed since they were reviewed");
    this.name = "DraftsChangedSinceReviewError";
  }
}

/** Names the exact drafts and schedule notes a publish of these days would put out. */
export async function fetchScheduleDraftsFingerprint(input: {
  orgId: string;
  startDate: string;
  endDate: string;
  client: SupabaseClient;
}): Promise<string> {
  const { data, error } = await input.client.rpc("schedule_drafts_fingerprint", {
    p_org_id: input.orgId,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
  });
  if (error) throw error;
  if (typeof data !== "string") throw new Error("No fingerprint for the schedule's drafts");
  return data;
}

/** Whether the database refused two shifts in one day for overlapping. */
export function isOverlapConflictError(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.includes("have overlapping time ranges");
}

/** The drafts whose own two shifts overlap, by the database's rule, to name in its refusal. */
export async function findOverlappingDrafts(input: {
  orgId: string;
  startDate: string;
  endDate: string;
  client: SupabaseClient;
}): Promise<Array<{ name: string; date: string }>> {
  type Row = {
    emp_id: string;
    date: string;
    drafts: Array<{
      custom_start_time: string | null;
      custom_end_time: string | null;
      segments: Array<{ position: number; shift_id: number | null; job_id: number }>;
    }>;
  };
  const rows = await fetchAllRows<Row>(
    (from, to) =>
      orgDb(input.client, input.orgId)
        .query("schedule_cells", (cells) =>
          cells.select(
            "id, emp_id, date, drafts:schedule_cell_snapshots!inner(custom_start_time, custom_end_time, segments:schedule_cell_segments(position, shift_id, job_id))",
          ),
        )
        .eq("drafts.snapshot_kind", "draft")
        .gte("date", input.startDate)
        .lte("date", input.endDate)
        .order("date")
        .order("id")
        .range(from, to) as unknown as PromiseLike<PagedQueryResult<Row>>,
  );
  const doubles = rows.flatMap((row) =>
    row.drafts.filter((draft) => draft.segments.length > 1).map((draft) => ({ row, draft })),
  );
  const overlapping: Row[] = [];
  const AT_ONCE = 8;
  for (let i = 0; i < doubles.length; i += AT_ONCE) {
    await Promise.all(
      doubles.slice(i, i + AT_ONCE).map(async ({ row, draft }) => {
        const segments = [...draft.segments].sort((a, b) => a.position - b.position);
        const { error } = await input.client.rpc("assert_non_overlapping_work_assignment_times", {
          p_org_id: input.orgId,
          p_shift_ids: segments.map((segment) => segment.shift_id),
          p_job_ids: segments.map((segment) => segment.job_id),
          p_custom_start: draft.custom_start_time,
          p_custom_end: draft.custom_end_time,
        });
        if (isOverlapConflictError(error)) overlapping.push(row);
        else if (error) throw error;
      }),
    );
  }
  if (overlapping.length === 0) return [];

  const { data: people, error: peopleError } = await orgDb(input.client, input.orgId)
    .query("employees", (employees) => employees.select("id, first_name, last_name"))
    .in("id", [...new Set(overlapping.map((row) => row.emp_id))]);
  if (peopleError) throw peopleError;
  const names = new Map(
    (
      (people ?? []) as Array<{ id: string; first_name: string | null; last_name: string | null }>
    ).map((person) => [
      person.id,
      [person.first_name, person.last_name].filter(Boolean).join(" ") || "Someone",
    ]),
  );
  return overlapping
    .map((row) => ({ name: names.get(row.emp_id) ?? "Someone", date: row.date }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export async function publishScheduleDirect(input: {
  orgId: string;
  startDate: string;
  endDate: string;
  actorId?: string;
  /** From `fetchScheduleDraftsFingerprint`: publish only these drafts, or nothing. */
  reviewed?: string;
  client?: SupabaseClient;
}): Promise<string | null> {
  const client = input.client ?? getServiceClient();
  const period = {
    p_org_id: input.orgId,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_actor_id: input.actorId ?? null,
  };
  const { data, error } = input.reviewed
    ? await client.rpc("publish_reviewed_schedule", { ...period, p_reviewed: input.reviewed })
    : await client.rpc("publish_schedule", period);

  if (error?.message?.includes("drafts changed since they were reviewed")) {
    throw new DraftsChangedSinceReviewError();
  }
  if (error) throw error;
  // The RPC returns the publish_history row it created, which the note-change
  // rows have to hang off.
  return typeof data === "string" ? data : null;
}

/** A note about to be published, read before the publish consumes its draft row. */
export interface PendingNotePublishChange {
  empId: string;
  date: string;
  kind: "new" | "deleted";
  updatedBy: string | null;
  state: NotePublishChangeState;
}

interface PendingNoteRow {
  id: number;
  emp_id: string;
  date: string;
  focus_area_id: number | null;
  shift_id: number | null;
  job_id: number | null;
  indicator_type_id: number;
  status: string;
  updated_by: string | null;
  indicator_types: { name: string | null; color: string | null } | null;
}

/**
 * Reads the note changes a publish is about to commit.
 *
 * Must run BEFORE `publishScheduleDirect`, for the same reason
 * `fetchScheduleDraftBreakdown` does: the RPC promotes draft notes and deletes
 * the ones marked for removal, so afterwards there is nothing left to describe.
 */
export async function fetchPendingNotePublishChanges(input: {
  orgId: string;
  startDate: string;
  endDate: string;
  serviceClient?: SupabaseClient;
}): Promise<PendingNotePublishChange[]> {
  const serviceClient = input.serviceClient ?? getServiceClient();
  // Paged, not capped: a silently truncated read loses the history for every
  // note past the cap, and the publish that consumed them cannot be replayed.
  const buildPage = (from: number, to: number) =>
    orgDb(serviceClient, input.orgId)
      .query("schedule_notes", (rows) =>
        rows.select(
          "id, emp_id, date, focus_area_id, shift_id, job_id, indicator_type_id, status, updated_by, indicator_types(name, color)",
        ),
      )
      .gte("date", input.startDate)
      .lte("date", input.endDate)
      .in("status", ["draft", "draft_deleted"])
      .order("id", { ascending: true })
      .range(from, to);

  const rows = await fetchAllRows<PendingNoteRow>(
    buildPage as unknown as (
      from: number,
      to: number,
    ) => PromiseLike<PagedQueryResult<PendingNoteRow>>,
  );

  return rows.map((row) => ({
    empId: row.emp_id,
    date: row.date,
    kind: row.status === "draft_deleted" ? ("deleted" as const) : ("new" as const),
    updatedBy: row.updated_by,
    state: {
      type: "note" as const,
      indicatorTypeId: row.indicator_type_id,
      focusAreaId: row.focus_area_id,
      shiftId: row.shift_id,
      jobId: row.job_id,
      indicatorName: row.indicator_types?.name ?? "Note",
      indicatorColor: row.indicator_types?.color ?? "#94a3b8",
    },
  }));
}

/**
 * Records published note changes against the publish they belong to.
 *
 * This lives here rather than inside `publish_schedule` because an edit to that
 * RPC only reaches a provisioned database through a full reset. The rows reuse
 * the existing `schedule_publish_changes` shape: the note payload sits in the
 * state column its direction implies, and readers tell the two apart by its
 * `type` discriminator.
 */
export async function recordNotePublishChanges(input: {
  orgId: string;
  publishHistoryId: string;
  changes: PendingNotePublishChange[];
  serviceClient?: SupabaseClient;
}): Promise<void> {
  if (input.changes.length === 0) return;
  const serviceClient = input.serviceClient ?? getServiceClient();
  const { error } = await orgDb(serviceClient, input.orgId).insert(
    "schedule_publish_changes",
    input.changes.map((change) => ({
      publish_history_id: input.publishHistoryId,
      org_id: input.orgId,
      emp_id: change.empId,
      date: change.date,
      kind: change.kind,
      from_state: change.kind === "deleted" ? change.state : null,
      to_state: change.kind === "deleted" ? null : change.state,
      updated_by: change.updatedBy,
    })),
  );

  if (error) throw error;
}

/**
 * Deletes draft schedule state. `startDate`/`endDate` bound it to a date range
 * the same way `publishScheduleDirect` bounds a publish — callers that show the
 * user a count for one window must pass that window, or they delete far more
 * than they counted. Omitting both discards every date in the org, which only
 * unattended tooling should ask for.
 *
 * One database transaction: the function locks each candidate cell before
 * deciding whether it is draft-only, so a publish landing between selection
 * and deletion can no longer lose published data (audit finding F-03).
 */
export async function discardScheduleDraftsDirect(input: {
  orgId: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  serviceClient?: SupabaseClient;
}): Promise<void> {
  const serviceClient = input.serviceClient ?? getServiceClient();
  const { error } = await serviceClient.rpc("discard_schedule_drafts", {
    p_org_id: input.orgId,
    p_user_id: input.userId ?? null,
    p_start_date: input.startDate ?? null,
    p_end_date: input.endDate ?? null,
  });
  if (error) throw error;
}
