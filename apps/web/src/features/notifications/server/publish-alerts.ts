import { notePublishChangeStateSchema, type ScheduleCellState } from "@dubgrid/contracts";
import { orgDb } from "@/lib/db/org-db";
import { fetchAllRows } from "@/lib/db/shared";
import { buildPermissionContext, scheduleViewerVisibility } from "@dubgrid/authz";
import {
  cellStateToChangeDay,
  describeShiftChange,
  describeShiftChangeFields,
  type ShiftChangeResolvers,
} from "@dubgrid/schedule-core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminPermissions, OrganizationRole } from "@/types";
import { isNoOpPublishChange, isNotePublishChangeRow } from "@/lib/db/publish-history";
import logger from "@/lib/logger";
import { chunkIds } from "./contact-eligibility";
import { sendNotificationsToMany, type BulkNotification } from "./sender";
import {
  buildNoteChangeAlert,
  noteChangesToTell,
  withNoteChanges,
  type ChangedNote,
} from "./note-change-alert";
import {
  buildSchedulePublishedAlert,
  buildShiftChangeAlert,
  readCellState,
  type ChangedDayInput,
} from "./shift-change-alert";

interface ChangeRow {
  emp_id: string;
  date: string;
  kind: string;
  from_state: unknown;
  to_state: unknown;
}

function readChangedNote(row: ChangeRow): (ChangedNote & { empId: string }) | null {
  const kind = row.kind === "deleted" ? "deleted" : "new";
  const state = notePublishChangeStateSchema.safeParse(
    kind === "deleted" ? row.from_state : row.to_state,
  );
  return state.success ? { empId: row.emp_id, date: row.date, kind, state: state.data } : null;
}

/** Days staff had never been shown before this publish: a first publication is never a change (F-340). */
async function findFirstPublishedDays(
  serviceClient: SupabaseClient,
  orgId: string,
  publishHistoryId: string,
  dates: string[],
): Promise<(date: string) => boolean> {
  if (dates.length === 0) return () => false;
  const sorted = [...dates].sort();
  const earlier = await fetchAllRows<{ start_date: string; end_date: string }>((from, to) =>
    orgDb(serviceClient, orgId)
      .query("publish_history", (rows) => rows.select("id, start_date, end_date"))
      .neq("id", publishHistoryId)
      .lte("start_date", sorted[sorted.length - 1]!)
      .gte("end_date", sorted[0]!)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return (date) => !earlier.some((range) => range.start_date <= date && range.end_date >= date);
}

/**
 * Sends each person whose shifts a publish changed one alert listing every
 * changed day (item 46e), with push and, under their schedule email
 * preference, an email. Notes added to or removed from their shifts join that
 * alert, or are one of their own when nothing else changed. The publisher gets none. Whether a person sees what
 * each day was follows the organization's choice for staff (item 46f).
 * Never throws: the publish has already committed.
 */
export async function notifyPublishedShiftChanges(input: {
  serviceClient: SupabaseClient;
  orgId: string;
  publishHistoryId: string;
  actorId: string;
  /** Names for the organization's shifts, jobs, focus areas and absences, archived included. */
  loadResolvers: () => Promise<ShiftChangeResolvers>;
}): Promise<void> {
  const { serviceClient, orgId, publishHistoryId, actorId } = input;
  try {
    const rows = await fetchAllRows<ChangeRow>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("schedule_publish_changes", (rows) =>
          rows.select("id, emp_id, date, kind, from_state, to_state"),
        )
        .eq("publish_history_id", publishHistoryId)
        .order("id", { ascending: true })
        .range(from, to),
    );
    const noteRows = rows.filter(isNotePublishChangeRow).flatMap((row) => {
      const note = readChangedNote(row);
      return note ? [note] : [];
    });
    const cellRows = rows.filter(
      (row) =>
        !isNotePublishChangeRow(row) &&
        !isNoOpPublishChange({
          kind: row.kind as "new" | "modified" | "deleted",
          fromState: readCellState(row.from_state) ?? null,
          toState: readCellState(row.to_state) ?? null,
        }),
    );
    if (cellRows.length === 0 && noteRows.length === 0) return;

    const isFirstPublication = await findFirstPublishedDays(
      serviceClient,
      orgId,
      publishHistoryId,
      cellRows.map((row) => row.date),
    );
    const empIds = [
      ...new Set([...cellRows.map((row) => row.emp_id), ...noteRows.map((note) => note.empId)]),
    ];
    const [employees, { data: org, error: orgError }] = await Promise.all([
      Promise.all(
        chunkIds(empIds).map(async (ids) => {
          const { data, error } = await orgDb(serviceClient, orgId)
            .query("employees", (rows) => rows.select("id, user_id"))
            .in("id", ids);
          if (error) throw error;
          return (data ?? []) as { id: string; user_id: string | null }[];
        }),
      ).then((pages) => pages.flat()),
      serviceClient
        .from("organizations")
        .select("staff_see_shift_changes")
        .eq("id", orgId)
        .maybeSingle(),
    ]);
    if (orgError) throw orgError;

    const userByEmp = new Map<string, string>();
    for (const row of employees) {
      if (row.user_id && row.user_id !== actorId) userByEmp.set(row.id, row.user_id);
    }
    if (userByEmp.size === 0) return;

    const userIds = [...new Set(userByEmp.values())];
    const [resolvers, memberships] = await Promise.all([
      input.loadResolvers(),
      Promise.all(
        chunkIds(userIds).map(async (ids) => {
          const { data, error } = await orgDb(serviceClient, orgId)
            .query("organization_memberships", (rows) =>
              rows.select("user_id, org_role, admin_permissions"),
            )
            .in("user_id", ids)
            .is("archived_at", null);
          if (error) throw error;
          return (data ?? []) as {
            user_id: string;
            org_role: OrganizationRole | null;
            admin_permissions: AdminPermissions | null;
          }[];
        }),
      ).then((pages) => pages.flat()),
    ]);

    const showDetailsFor = new Map<string, boolean>();
    for (const row of memberships) {
      const permissions = buildPermissionContext(
        row.org_role ?? "user",
        orgId,
        row.admin_permissions,
      );
      showDetailsFor.set(
        row.user_id,
        scheduleViewerVisibility(permissions, {
          staffSeeShiftChanges: (org?.staff_see_shift_changes as boolean | null) ?? true,
        }).showChangeDetails,
      );
    }

    const daysByUser = new Map<string, ChangedDayInput[]>();
    const changedCellsByEmp = new Map<string, Map<string, ScheduleCellState | null>>();
    for (const row of cellRows) {
      const userId = userByEmp.get(row.emp_id);
      const from = readCellState(row.from_state);
      const to = readCellState(row.to_state);
      if (!userId || from === undefined || to === undefined) continue;
      const changedCells = changedCellsByEmp.get(row.emp_id) ?? new Map();
      changedCellsByEmp.set(row.emp_id, changedCells.set(row.date, to));
      const before = cellStateToChangeDay(from, resolvers);
      const after = cellStateToChangeDay(to, resolvers);
      const change = describeShiftChange(before, after, { date: row.date });
      const fields = describeShiftChangeFields(before, after, change);
      daysByUser.set(userId, [
        ...(daysByUser.get(userId) ?? []),
        { date: row.date, change, fields, isNew: isFirstPublication(row.date) },
      ]);
    }

    const notesByUser = new Map<string, { empId: string; notes: ChangedNote[] }>();
    for (const [empId, userId] of userByEmp) {
      const notes = noteChangesToTell(
        noteRows.filter((note) => note.empId === empId),
        changedCellsByEmp.get(empId) ?? new Map(),
      );
      if (notes.length === 0) continue;
      notesByUser.set(userId, {
        empId,
        notes: [...(notesByUser.get(userId)?.notes ?? []), ...notes],
      });
    }

    const shiftAlerts: BulkNotification[] = [];
    const publishedAlerts: BulkNotification[] = [];
    const noteAlerts: BulkNotification[] = [];
    for (const userId of userIds) {
      // A person no longer in the organization gets nothing.
      const showDetails = showDetailsFor.get(userId);
      if (showDetails === undefined) continue;
      const changed = notesByUser.get(userId);
      const days = daysByUser.get(userId) ?? [];
      const publishedAlert = buildSchedulePublishedAlert({ days, publishHistoryId });
      const shiftAlert =
        publishedAlert ?? buildShiftChangeAlert({ days, showDetails, publishHistoryId });
      if (shiftAlert) {
        (publishedAlert ? publishedAlerts : shiftAlerts).push({
          userId,
          ...withNoteChanges(shiftAlert, changed?.notes ?? [], showDetails),
        });
        continue;
      }
      const noteAlert =
        changed && buildNoteChangeAlert({ ...changed, showDetails, publishHistoryId });
      if (noteAlert) noteAlerts.push({ userId, ...noteAlert });
    }
    // One batch for everyone, rather than a query chain per person (F-146).
    await Promise.all([
      shiftAlerts.length > 0 && sendNotificationsToMany(orgId, "shift_change", shiftAlerts),
      publishedAlerts.length > 0 &&
        sendNotificationsToMany(orgId, "schedule_published", publishedAlerts),
      noteAlerts.length > 0 &&
        sendNotificationsToMany(orgId, "schedule_note_published", noteAlerts),
    ]);
  } catch (error) {
    logger.error({ error, orgId, publishHistoryId }, "Shift change alerts failed");
  }
}
