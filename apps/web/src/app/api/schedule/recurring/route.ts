import { redirectBodyOrgIds } from "@/app/api/shared/redirect-org-ids";
import { auditOrigin } from "@/lib/audit/origin";
import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { DbRecurringShift } from "@dubgrid/db-types";
import { recurringScheduleDraftSchema, scheduleCellStateSchema } from "@dubgrid/contracts";
import { requireOrgPermissions, resolveEffectiveOrgId } from "@/app/api/shared/permissions";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import { fetchAssignmentIdByPairMap } from "@/app/api/shared/schedule";
import { HIDDEN_ABSENCE_TYPE, maskCellStateAbsence } from "@dubgrid/domain";
import { rowToRecurringShift } from "@/lib/db/mappers";
import { resolveAbsenceNameMask } from "@/lib/server/absence-visibility";
import { RECURRING_SHIFT_COLS, fetchAllRows } from "@/lib/db/shared";
import { API_ERRORS, DEFAULT_ERROR_FALLBACK } from "@dubgrid/client-errors";
import { MAX_RECURRING_CHANGES_PER_SAVE } from "@/features/schedule/recurring-save";
import type { AuditAction, AuditResourceType } from "@/lib/audit";
import logger from "@/lib/logger";
import { readJsonBody } from "@/lib/request-body";
import * as Sentry from "@/lib/sentry";
import { formatClientErrorMessage } from "@/lib/client-facing";

export const dynamic = "force-dynamic";

/** Writes the audit row after the response, so the schedule-edit path never waits on it. */
function logScheduleAudit(
  serviceClient: SupabaseClient,
  entry: {
    orgId: string;
    actorId: string;
    actorEmail: string | null;
    action: AuditAction;
    resourceType: AuditResourceType;
    resourceId: string | null;
    details: Record<string, unknown>;
  },
): void {
  after(async () => {
    try {
      const { error } = await serviceClient.from("audit_log").insert({
        ...(await auditOrigin()),
        org_id: entry.orgId,
        actor_id: entry.actorId,
        actor_email: entry.actorEmail,
        action: entry.action,
        resource_type: entry.resourceType,
        resource_id: entry.resourceId,
        details: entry.details,
      });
      if (error) {
        logger.error({ error, action: entry.action }, "Schedule audit log write failed");
      }
    } catch (error) {
      logger.error({ error, action: entry.action }, "Schedule audit log write failed");
    }
  });
}

// A recurring schedule is a plan, and an absence beside a shift records time
// someone missed on one day (item 50), so it never repeats.
const RECURRING_REST_OF_DAY_ABSENCE_ERROR = "A recurring shift can't include an absence beside it.";

const mapEntrySchema = z.array(z.tuple([z.number().int(), z.string()]));

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("fetchRecurringShifts"),
    orgId: z.guid(),
    employeeId: z.guid().optional(),
    assignmentLabels: mapEntrySchema.optional(),
    absenceTypeLabels: mapEntrySchema.optional(),
    includeArchived: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("getRecurringDraft"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("saveRecurringDraft"),
    orgId: z.guid(),
    draftData: recurringScheduleDraftSchema,
  }),
  z.object({
    action: z.literal("deleteRecurringDraft"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("upsertRecurringShift"),
    orgId: z.guid(),
    employeeId: z.guid(),
    dayOfWeek: z.number().int().min(0).max(6),
    input: scheduleCellStateSchema,
    effectiveFrom: z.string().date(),
  }),
  z.object({
    action: z.literal("deleteRecurringShift"),
    orgId: z.guid(),
    employeeId: z.guid(),
    dayOfWeek: z.number().int().min(0).max(6),
  }),
  // Bulk form of the two actions above. The recurring-schedule editor saves a
  // whole grid at once; one request per cell meant an employees x days fan-out
  // of sequential HTTP calls, each paying its own requireOrgPermissions
  // (a getUser round trip plus four queries). This authorises once.
  z.object({
    action: z.literal("saveRecurringShifts"),
    orgId: z.guid(),
    effectiveFrom: z.string().date(),
    changes: z
      .array(
        z.object({
          employeeId: z.guid(),
          dayOfWeek: z.number().int().min(0).max(6),
          // null = clear this day for this employee
          input: scheduleCellStateSchema.nullable(),
        }),
      )
      .min(1)
      .max(MAX_RECURRING_CHANGES_PER_SAVE),
  }),
  z.object({
    action: z.literal("fetchShiftPreferences"),
    orgId: z.guid(),
    employeeId: z.guid().optional(),
  }),
  z.object({
    action: z.literal("saveShiftPreference"),
    orgId: z.guid(),
    employeeId: z.guid(),
    // null = no preference
    preference: z
      .object({
        mode: z.enum(["prefers", "only"]),
        shiftIds: z.array(z.number().int().positive()).min(1).max(50),
      })
      .nullable(),
  }),
  z.object({
    action: z.literal("fetchJobPreferences"),
    orgId: z.guid(),
    employeeId: z.guid().optional(),
  }),
  z.object({
    action: z.literal("saveJobPreference"),
    orgId: z.guid(),
    employeeId: z.guid(),
    // null = no preference
    preference: z
      .object({
        mode: z.enum(["prefers", "only"]),
        jobIds: z.array(z.number().int().positive()).min(1).max(50),
      })
      .nullable(),
  }),
]);

/** Where each kind of preference lives, and the table its ids must belong to. */
const PREFERENCE_STORES = {
  shift: {
    table: "employee_shift_preferences",
    idsColumn: "shift_ids",
    idsKey: "shiftIds",
    owner: "shift_categories",
    audit: "shift_preference.saved",
  },
  job: {
    table: "employee_job_preferences",
    idsColumn: "job_ids",
    idsKey: "jobIds",
    owner: "jobs",
    audit: "job_preference.saved",
  },
} as const;

interface PreferenceRow {
  employee_id: string;
  mode: "prefers" | "only";
  shift_ids?: number[];
  job_ids?: number[];
}

function canReadRecurring(
  permissions: ReturnType<typeof import("@dubgrid/authz").buildPermissionContext>,
) {
  return (
    permissions.isGridmaster ||
    permissions.isSuperAdmin ||
    permissions.canViewRecurringShifts ||
    permissions.canManageRecurringShifts
  );
}

function canManageRecurring(
  permissions: ReturnType<typeof import("@dubgrid/authz").buildPermissionContext>,
) {
  return (
    permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageRecurringShifts
  );
}

/** Schedulers see preferences in the shift editor even without the recurring permissions. */
function canReadPreferences(
  permissions: ReturnType<typeof import("@dubgrid/authz").buildPermissionContext>,
) {
  return canReadRecurring(permissions) || permissions.canEditShifts;
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const data = parsed.data;

  // Sandbox redirect.
  // Captured so the switch arms below authorize against the caller this block
  // already verified. requireOrgPermissions otherwise re-runs getUser(), which
  // is a network round trip to Supabase Auth, not a cookie read.
  let actor: User | undefined;
  {
    const auth = await requireAuthenticatedUser(req);
    if (!("response" in auth)) {
      actor = auth.user;
      redirectBodyOrgIds(data, await resolveEffectiveOrgId(req, auth.user.id, data.orgId));
    }
  }

  try {
    switch (data.action) {
      case "fetchRecurringShifts": {
        const auth = await requireOrgPermissions(req, data.orgId, canReadRecurring, { actor });
        if ("response" in auth) {
          return auth.response;
        }

        const rows = await fetchAllRows<DbRecurringShift>((from, to) => {
          let query = orgDb(auth.serviceClient, auth.orgId)
            .query("recurring_shifts", (rows) => rows.select(RECURRING_SHIFT_COLS))
            .order("day_of_week")
            .order("effective_from", { ascending: false })
            .order("id");
          if (!data.includeArchived) {
            query = query.is("archived_at", null);
          }
          if (data.employeeId) {
            query = query.eq("emp_id", data.employeeId);
          }
          return query.range(from, to);
        });

        const assignmentLabelMap = new Map<number, string>(data.assignmentLabels ?? []);
        const absenceTypeMap = new Map<number, string>(data.absenceTypeLabels ?? []);
        const [assignmentIdByPair, absenceMask] = await Promise.all([
          fetchAssignmentIdByPairMap(auth.serviceClient, data.orgId),
          resolveAbsenceNameMask(auth.serviceClient, auth.orgId, {
            // Whoever edits these schedules saves them back whole, absences included.
            showAbsenceNames:
              auth.scheduleVisibility.showAbsenceNames || auth.permissions.canManageRecurringShifts,
            userId: auth.actor.id,
          }),
        ]);
        if (absenceMask) absenceTypeMap.set(HIDDEN_ABSENCE_TYPE.id, HIDDEN_ABSENCE_TYPE.label);

        return NextResponse.json({
          rows: rows.map((row) =>
            rowToRecurringShift(
              { ...row, state: maskCellStateAbsence(absenceMask, row.emp_id, row.state) },
              assignmentLabelMap,
              absenceTypeMap,
              undefined,
              assignmentIdByPair,
            ),
          ),
        });
      }

      case "getRecurringDraft": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, { actor });
        if ("response" in auth) {
          return auth.response;
        }

        const { data: row, error } = await auth.serviceClient
          .from("recurring_shifts_draft_sessions")
          .select("id, org_id, saved_by, draft_data, saved_at")
          .eq("org_id", data.orgId)
          .eq("saved_by", auth.actor.id)
          .maybeSingle();
        if (error) {
          throw error;
        }

        return NextResponse.json({
          draft: row
            ? {
                id: row.id,
                orgId: row.org_id,
                savedBy: row.saved_by,
                draftData: row.draft_data,
                savedAt: row.saved_at,
              }
            : null,
        });
      }

      case "saveRecurringDraft": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        const { data: existing, error: existingError } = await auth.serviceClient
          .from("recurring_shifts_draft_sessions")
          .select("id")
          .eq("org_id", data.orgId)
          .eq("saved_by", auth.actor.id)
          .maybeSingle();
        if (existingError) {
          throw existingError;
        }

        if (existing?.id) {
          const { error } = await auth.serviceClient
            .from("recurring_shifts_draft_sessions")
            .update({
              saved_by: auth.actor.id,
              draft_data: data.draftData,
              saved_at: new Date().toISOString(),
            })
            .eq("id", existing.id);
          if (error) {
            throw error;
          }
        } else {
          const { error } = await auth.serviceClient
            .from("recurring_shifts_draft_sessions")
            .insert({
              org_id: data.orgId,
              saved_by: auth.actor.id,
              draft_data: data.draftData,
              saved_at: new Date().toISOString(),
            });
          if (error) {
            throw error;
          }
        }

        return NextResponse.json({ success: true });
      }

      case "deleteRecurringDraft": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await auth.serviceClient
          .from("recurring_shifts_draft_sessions")
          .delete()
          .eq("org_id", data.orgId)
          .eq("saved_by", auth.actor.id);
        if (error) {
          throw error;
        }

        return NextResponse.json({ success: true });
      }

      case "upsertRecurringShift": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        if (data.input.kind === "worked" && data.input.segments.length === 0) {
          return NextResponse.json(
            { error: "A recurring schedule needs at least one shift." },
            { status: 400 },
          );
        }
        if (data.input.kind === "worked" && data.input.absenceTypeId != null) {
          return NextResponse.json({ error: RECURRING_REST_OF_DAY_ABSENCE_ERROR }, { status: 400 });
        }

        const { error } = await auth.userClient.rpc("upsert_recurring_shift", {
          p_emp_id: data.employeeId,
          p_org_id: data.orgId,
          p_day_of_week: data.dayOfWeek,
          p_state: data.input,
          p_effective_from: data.effectiveFrom,
        });
        if (error) {
          throw error;
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "recurring_shift.upserted",
          resourceType: "recurring_shift",
          resourceId: `${data.employeeId}_${data.dayOfWeek}`,
          details: {
            dayOfWeek: data.dayOfWeek,
            effectiveFrom: data.effectiveFrom,
            input: data.input,
          },
        });
        return NextResponse.json({ success: true });
      }

      case "deleteRecurringShift": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await orgDb(auth.serviceClient, auth.orgId)
          .query("recurring_shifts", (rows) =>
            rows.update({ archived_at: new Date().toISOString() }),
          )
          .eq("emp_id", data.employeeId)
          .eq("day_of_week", data.dayOfWeek)
          .is("archived_at", null);
        if (error) {
          throw error;
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "recurring_shift.deleted",
          resourceType: "recurring_shift",
          resourceId: `${data.employeeId}_${data.dayOfWeek}`,
          details: { dayOfWeek: data.dayOfWeek },
        });

        return NextResponse.json({ success: true });
      }

      case "saveRecurringShifts": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        if (
          data.changes.some(
            (change) => change.input?.kind === "worked" && change.input.absenceTypeId != null,
          )
        ) {
          return NextResponse.json({ error: RECURRING_REST_OF_DAY_ABSENCE_ERROR }, { status: 400 });
        }
        const invalid = data.changes.find(
          (change) => change.input?.kind === "worked" && (change.input.segments?.length ?? 0) === 0,
        );
        if (invalid) {
          return NextResponse.json(
            { error: "A recurring schedule needs at least one shift." },
            { status: 400 },
          );
        }

        // Parallel: each change targets a distinct (employee, day) row, so there
        // is no ordering dependency. A partial failure leaves the successful
        // rows applied, so those are logged and the answer says some saved.
        const settled = await Promise.allSettled(
          data.changes.map(async (change) => {
            if (change.input) {
              const { error } = await auth.userClient.rpc("upsert_recurring_shift", {
                p_emp_id: change.employeeId,
                p_org_id: data.orgId,
                p_day_of_week: change.dayOfWeek,
                p_state: change.input,
                p_effective_from: data.effectiveFrom,
              });
              if (error) throw error;
            } else {
              const { error } = await orgDb(auth.serviceClient, auth.orgId)
                .query("recurring_shifts", (rows) =>
                  rows.update({ archived_at: new Date().toISOString() }),
                )
                .eq("emp_id", change.employeeId)
                .eq("day_of_week", change.dayOfWeek)
                .is("archived_at", null);
              if (error) throw error;
            }
          }),
        );

        const applied = data.changes.filter((_, index) => settled[index].status === "fulfilled");
        const failure = settled.find((result) => result.status === "rejected");
        if (failure && applied.length === 0) throw failure.reason;

        // One audit entry for the save, not one per cell — the per-cell actions
        // each wrote their own, which turned a grid save into dozens of rows.
        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "recurring_shift.upserted",
          resourceType: "recurring_shift",
          resourceId: null,
          details: {
            changed: applied.length,
            cleared: applied.filter((change) => !change.input).length,
          },
        });
        if (failure) {
          logger.error(
            { error: failure.reason, orgId: data.orgId, saved: applied.length },
            "Some recurring shifts did not save",
          );
          return NextResponse.json(
            { error: "Some of the recurring schedule wasn't saved. Try again." },
            { status: 500 },
          );
        }

        return NextResponse.json({ success: true, count: data.changes.length });
      }

      case "fetchShiftPreferences":
      case "fetchJobPreferences": {
        const auth = await requireOrgPermissions(req, data.orgId, canReadPreferences, { actor });
        if ("response" in auth) {
          return auth.response;
        }

        const store = PREFERENCE_STORES[data.action === "fetchJobPreferences" ? "job" : "shift"];
        let query = orgDb(auth.serviceClient, auth.orgId).query(store.table, (rows) =>
          rows.select(`employee_id, mode, ${store.idsColumn}`),
        );
        if (data.employeeId) {
          query = query.eq("employee_id", data.employeeId);
        }
        const { data: rows, error } = await query;
        if (error) {
          throw error;
        }

        return NextResponse.json({
          preferences: ((rows ?? []) as PreferenceRow[]).map((row) => ({
            employeeId: row.employee_id,
            mode: row.mode,
            [store.idsKey]: (row[store.idsColumn] ?? []).map(Number),
          })),
        });
      }

      case "saveShiftPreference":
      case "saveJobPreference": {
        const auth = await requireOrgPermissions(req, data.orgId, canManageRecurring, {
          actor,
          gridmasterNeedsImpersonation: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        // The person and every shift must belong to this organization.
        const { data: employee, error: employeeError } = await orgDb(auth.serviceClient, auth.orgId)
          .query("employees", (rows) => rows.select("id"))
          .eq("id", data.employeeId)
          .maybeSingle();
        if (employeeError) {
          throw employeeError;
        }
        if (!employee) {
          return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
        }

        const store = PREFERENCE_STORES[data.action === "saveJobPreference" ? "job" : "shift"];
        const preference = data.preference && {
          mode: data.preference.mode,
          ids: "jobIds" in data.preference ? data.preference.jobIds : data.preference.shiftIds,
        };
        if (!preference) {
          const { error } = await orgDb(auth.serviceClient, auth.orgId)
            .query(store.table, (rows) => rows.delete())
            .eq("employee_id", data.employeeId);
          if (error) {
            throw error;
          }
        } else {
          const ids = [...new Set(preference.ids)];
          const { data: owned, error: ownedError } = await orgDb(auth.serviceClient, auth.orgId)
            .query(store.owner, (rows) => rows.select("id"))
            .in("id", ids);
          if (ownedError) {
            throw ownedError;
          }
          if ((owned ?? []).length !== ids.length) {
            return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
          }
          const { error } = await orgDb(auth.serviceClient, auth.orgId).upsert(
            store.table,
            {
              employee_id: data.employeeId,
              mode: preference.mode,
              [store.idsColumn]: ids,
              updated_by: auth.actor.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "employee_id" },
          );
          if (error) {
            throw error;
          }
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: store.audit,
          resourceType: "employee",
          resourceId: data.employeeId,
          details: preference
            ? {
                mode: preference.mode,
                [store === PREFERENCE_STORES.job ? "jobs" : "shifts"]: preference.ids.length,
              }
            : { cleared: true },
        });

        return NextResponse.json({ success: true });
      }
    }
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "schedule/recurring" } });
    logger.error({ error }, "Recurring schedule operation failed");
    return NextResponse.json(
      { error: formatClientErrorMessage(error, DEFAULT_ERROR_FALLBACK) },
      { status: 500 },
    );
  }
}
