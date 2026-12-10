import { z } from "zod";

export const scheduleCellKindSchema = z.enum(["worked", "absence", "deleted"]);

export const scheduleCellSegmentSchema = z.object({
  shiftId: z.number().int().nullable(),
  jobId: z.number().int(),
  position: z.number().int().nonnegative(),
  isMentored: z.boolean().optional(),
  /** The shift's lasting key (item 65a); absent from states stored before it. */
  shiftKey: z.string().uuid().nullish(),
});

export const scheduleCellStateSchema = z
  .object({
    kind: scheduleCellKindSchema,
    segments: z.array(scheduleCellSegmentSchema).default([]),
    focusAreaId: z.number().int().nullable().optional(),
    absenceTypeId: z.number().int().nullable().default(null),
    customStartTime: z.string().nullable().default(null),
    customEndTime: z.string().nullable().default(null),
    /**
     * The time a worked cell's absence covers (item 50b), `HH:MM`, crossing
     * midnight when the end is at or before the start. Null on an older,
     * untimed absence, which reads as "rest of the day".
     */
    absenceStartTime: z.string().nullable().optional(),
    absenceEndTime: z.string().nullable().optional(),
    seriesId: z.string().nullable().default(null),
    fromRecurring: z.boolean().default(false),
  })
  .superRefine((state, ctx) => {
    const hasAbsenceTimes = state.absenceStartTime != null || state.absenceEndTime != null;
    if (hasAbsenceTimes && (state.kind !== "worked" || state.absenceTypeId == null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only an absence beside a shift has its own times",
        path: ["absenceStartTime"],
      });
    } else if ((state.absenceStartTime == null) !== (state.absenceEndTime == null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An absence needs both a start and an end time",
        path: [state.absenceStartTime == null ? "absenceStartTime" : "absenceEndTime"],
      });
    }

    if (state.kind === "worked") {
      if (state.segments.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Worked schedule cells require at least one segment",
          path: ["segments"],
        });
      }
      // A worked cell's absenceTypeId is its absence for the rest of the day,
      // such as the Bereavement in D/Bereavement (item 45).
      return;
    }

    if (state.kind === "absence") {
      if (state.absenceTypeId == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Absence schedule cells require an absence type",
          path: ["absenceTypeId"],
        });
      }
      if (state.segments.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Absence schedule cells cannot include worked segments",
          path: ["segments"],
        });
      }
      return;
    }

    if (state.segments.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Deleted schedule cells cannot include worked segments",
        path: ["segments"],
      });
    }
    if (state.absenceTypeId != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Deleted schedule cells cannot include an absence type",
        path: ["absenceTypeId"],
      });
    }
  });

/**
 * A published note change, stored in a `schedule_publish_changes` row's
 * `to_state` (added) or `from_state` (removed).
 *
 * Notes live outside the schedule-cell snapshot system, so they have no cell
 * state to record. The `type` discriminator is what every reader of that table
 * filters on to keep note rows out of the shift-change paths. Indicator name
 * and colour are denormalized because a removed note still has to render after
 * its indicator type is archived.
 */
export const notePublishChangeStateSchema = z.object({
  type: z.literal("note"),
  indicatorTypeId: z.number().int(),
  focusAreaId: z.number().int().nullable(),
  /** Absent on changes recorded before notes belonged to a shift (063). */
  shiftId: z.number().int().nullable().optional(),
  jobId: z.number().int().nullable().optional(),
  indicatorName: z.string(),
  indicatorColor: z.string(),
});

export function isNotePublishChangeState(state: unknown): boolean {
  return (
    typeof state === "object" && state !== null && (state as { type?: unknown }).type === "note"
  );
}

/**
 * A saved recurring-schedule draft: employee id -> day of week -> cell state,
 * where null clears that day.
 *
 * Declared here rather than at the route because `z.record(key, value)` decides
 * which overload it was handed with `value instanceof ZodType`. A schema that
 * crosses a package boundary can carry a second copy of zod with it, that check
 * then reads false, and the record silently degrades to `Record<string, string>`
 * and rejects every real draft as invalid input. Building the whole record with
 * one zod keeps the check honest.
 */
export const recurringScheduleDraftSchema = z.record(
  z.string(),
  z.record(z.string(), scheduleCellStateSchema.nullable()),
);

export const resolvedSchedulePresentationSegmentSchema = z.object({
  shiftId: z.number().int().nullable().optional(),
  jobId: z.number().int().nullable().optional(),
  label: z.string().optional(),
  shiftName: z.string().nullable().optional(),
  jobName: z.string().nullable().optional(),
  jobSortOrder: z.number().int().nullable().optional(),
  jobColor: z.string().nullable().optional(),
  jobBorderColor: z.string().nullable().optional(),
  jobTextColor: z.string().nullable().optional(),
  shiftStartTime: z.string().nullable().optional(),
  shiftEndTime: z.string().nullable().optional(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  defaultDurationHours: z.number().nullable().optional(),
  defaultDurationMinutes: z.number().nullable().optional(),
  breakMinutes: z.number().int().nonnegative().nullable().optional(),
  focusAreaId: z.number().int().nullable().optional(),
  displayFocusAreaName: z.string().nullable().optional(),
  isMentored: z.boolean().optional(),
  /** The shift's lasting key (item 65a); absent from older servers. */
  shiftKey: z.string().nullable().optional(),
});

/**
 * A worked cell's absence for the rest of the day (item 45), shown after its
 * shifts. It has no times and never adds hours, so it is not a segment.
 */
export const resolvedRestOfDayAbsenceSchema = z.object({
  absenceTypeId: z.number().int(),
  label: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  borderColor: z.string().nullable(),
  textColor: z.string().nullable(),
  /** "HH:MM": the time it covers (item 50); absent or null when untimed. */
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  /** It comes before the shifts: they arrived late. */
  arrivedLate: z.boolean().optional(),
});

export const resolvedSchedulePresentationSchema = z.object({
  label: z.string(),
  shiftName: z.string().nullable().optional(),
  focusAreaId: z.number().int().nullable().optional(),
  focusAreaName: z.string().nullable().optional(),
  displayFocusAreaName: z.string().nullable().optional(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  shiftColor: z.string().nullable().optional(),
  shiftBorderColor: z.string().nullable().optional(),
  shiftTextColor: z.string().nullable().optional(),
  segments: z.array(resolvedSchedulePresentationSegmentSchema).default([]),
  // Optional, so an app or server from before item 45 still parses the other's payload.
  restOfDayAbsence: resolvedRestOfDayAbsenceSchema.nullable().optional(),
});

export type ScheduleCellKind = z.infer<typeof scheduleCellKindSchema>;
export type ScheduleCellSegment = z.infer<typeof scheduleCellSegmentSchema>;
export type ScheduleCellState = z.infer<typeof scheduleCellStateSchema>;
export type NotePublishChangeState = z.infer<typeof notePublishChangeStateSchema>;
export type RecurringScheduleDraftPayload = z.infer<typeof recurringScheduleDraftSchema>;
export type ResolvedSchedulePresentationSegment = z.infer<
  typeof resolvedSchedulePresentationSegmentSchema
>;
export type ResolvedSchedulePresentation = z.infer<typeof resolvedSchedulePresentationSchema>;

/**
 * Who approved, told apart from a named manager: a party who can approve
 * requests settled it on asking ("automatic"), or the viewer did ("you").
 * Optional for payloads from before it existed.
 */
const shiftRequestApprovalSchema = z.enum(["automatic", "you"]).nullable().optional();

/**
 * How a shift came to its person through an approved request: a pickup or a
 * swap, keyed by the shift's lasting key (item 65). The line it reads as is
 * `describeShiftRequestResult` in @dubgrid/domain.
 */
export const shiftRequestResultSchema = z.object({
  shiftKey: z.guid(),
  employeeId: z.guid(),
  date: z.string().date(),
  requestType: z.enum(["pickup", "swap"]),
  fromOpenShift: z.boolean(),
  otherEmployeeName: z.string().nullable(),
  approvedAt: z.string(),
  approvedByName: z.string().nullable(),
  approval: shiftRequestApprovalSchema,
});

/**
 * A shift that left its person through an approved request: given away in a
 * pickup, or called off. It is no longer in their cell, so it carries what it
 * was. The line it reads as is `describeDepartedShift` in @dubgrid/domain.
 */
export const departedShiftSchema = z.object({
  shiftKey: z.guid(),
  employeeId: z.guid(),
  date: z.string().date(),
  role: z.enum(["given", "called_off"]),
  /** Who picked it up; null for a call-off or someone this viewer can't see. */
  otherEmployeeName: z.string().nullable(),
  approvedAt: z.string(),
  approvedByName: z.string().nullable(),
  approval: shiftRequestApprovalSchema,
  shift: z.object({
    shiftId: z.number().int().nullable(),
    jobId: z.number().int().nullable(),
    start: z.string().nullable(),
    end: z.string().nullable(),
  }),
});

export const shiftRequestResultsResponseSchema = z.object({
  results: z.array(shiftRequestResultSchema),
  departed: z.array(departedShiftSchema).optional(),
});

export type ShiftRequestResult = z.infer<typeof shiftRequestResultSchema>;
export type DepartedShift = z.infer<typeof departedShiftSchema>;
export type ShiftRequestResultsResponse = z.infer<typeof shiftRequestResultsResponseSchema>;
