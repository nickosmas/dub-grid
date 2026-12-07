import { orgDb } from "@/lib/db/org-db";
import {
  maskPublishChangeRowAbsences,
  resolveAbsenceNameMask,
} from "@/lib/server/absence-visibility";
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { fetchHiddenStaffIds, requireOrgPermissions } from "@/app/api/shared/permissions";
import { withoutHiddenStaffRows } from "@dubgrid/data-access";
import {
  toNotePublishChanges,
  toPublishChanges,
  withoutChangeDetails,
  type ScheduleChangeRow,
} from "@/lib/db/publish-history";
import logger from "@/lib/logger";
import type { ApprovedRequestChange } from "@/types";

const querySchema = z
  .object({
    orgId: z.guid(),
    since: z.string().datetime({ offset: true }).optional(),
    includeCurrent: z.enum(["true", "false"]).optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
  })
  .refine((query) => Boolean(query.startDate) === Boolean(query.endDate));

const MAX_RECENT_HISTORY_ROWS = 200;
/** One approval writes at most four cells, so this covers the history rows' window. */
const MAX_RECENT_APPROVAL_CHANGE_ROWS = 1000;

const CHANGE_COLUMNS =
  "emp_id, date, kind, from_state, to_state, from_absence_type_id, to_absence_type_id, updated_by, from_custom_start, from_custom_end, to_custom_start, to_custom_end, shift_changes:schedule_shift_changes(item, shift_key, kind, from_item, to_item, request_role)";

/** A publish or an approved request, before masking: both carry the same change rows. */
interface RecordedChangeSet {
  id: string;
  requestId: string | null;
  request: ApprovedRequestChange | null;
  recordedBy: string | null;
  startDate: string;
  endDate: string;
  changeCount: number;
  rows: ScheduleChangeRow[];
  recordedAt: string;
}

interface EmbeddedRequest {
  type: ApprovedRequestChange["type"];
  requester_emp_id: string;
  target_emp_id: string | null;
  parent_request_id: string | null;
}

interface RecentQuery {
  since?: string;
  startDate?: string;
  endDate?: string;
}

interface PublishedPeriod {
  startDate: string;
  endDate: string;
  publishedAt: string;
}

interface RecentHistoryEntry {
  startDate: string;
  endDate: string;
  publishedAt: string;
  changes: ReturnType<typeof toPublishChanges>;
  noteChanges: ReturnType<typeof toNotePublishChanges>;
}

function coversDate(period: PublishedPeriod, date: string): boolean {
  return period.startDate <= date && period.endDate >= date;
}

/**
 * A `new` change is an addition only when an earlier publication already
 * covered its date; otherwise it is part of that period's first publication,
 * which the grid treats as the baseline rather than ringing every cell.
 *
 * The baseline has to come from the whole ledger, not from the rows this
 * request happened to return: the `since` form only returns publications
 * after the caller's last visit, so a week first published before that visit
 * had no older row in the result and every later addition to it read as
 * baseline, which the grid then refused to highlight. `priorPeriods` carries
 * the publications older than the result for the dates in question.
 */
function addNewAdditionFlags<TEntry extends RecentHistoryEntry>(
  entries: TEntry[],
  priorPeriods: PublishedPeriod[],
) {
  const isAddition = (entry: RecentHistoryEntry, kind: string, date: string) =>
    kind === "new" &&
    (entries.some((other) => other.publishedAt < entry.publishedAt && coversDate(other, date)) ||
      priorPeriods.some(
        (period) => period.publishedAt < entry.publishedAt && coversDate(period, date),
      ));

  return entries.map((entry) => ({
    ...entry,
    changes: entry.changes.map((change) => ({
      ...change,
      isNewAddition: isAddition(entry, change.kind, change.date),
    })),
    // Notes take the same baseline rule as cells: a period's first publication
    // is not a set of additions, so its notes must not be marked either while
    // every shift beside them stays clean.
    noteChanges: entry.noteChanges.map((change) => ({
      ...change,
      isNewAddition: isAddition(entry, change.kind, change.date),
    })),
  }));
}

/** Dates of `new` changes that no older row in the result already covers. */
function unresolvedNewChangeDates(entries: RecentHistoryEntry[]): string[] {
  const dates = new Set<string>();
  for (const entry of entries) {
    const candidates = [...entry.changes, ...entry.noteChanges];
    for (const change of candidates) {
      if (change.kind !== "new") continue;
      const covered = entries.some(
        (other) => other.publishedAt < entry.publishedAt && coversDate(other, change.date),
      );
      if (!covered) dates.add(change.date);
    }
  }
  return [...dates].sort();
}

async function fetchPriorPublishedPeriods(
  serviceClient: SupabaseClient,
  orgId: string,
  entries: RecentHistoryEntry[],
): Promise<PublishedPeriod[]> {
  const dates = unresolvedNewChangeDates(entries);
  if (dates.length === 0) return [];
  const newestPublishedAt = entries.reduce(
    (latest, entry) => (entry.publishedAt > latest ? entry.publishedAt : latest),
    entries[0]!.publishedAt,
  );
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("publish_history", (rows) => rows.select("start_date, end_date, published_at"))
    .lte("start_date", dates[dates.length - 1]!)
    .gte("end_date", dates[0]!)
    .lt("published_at", newestPublishedAt)
    .order("published_at", { ascending: false })
    .limit(MAX_RECENT_HISTORY_ROWS);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    publishedAt: row.published_at as string,
  }));
}

async function fetchPublishChangeSets(
  serviceClient: SupabaseClient,
  orgId: string,
  filter: RecentQuery,
): Promise<RecordedChangeSet[]> {
  let query = orgDb(serviceClient, orgId).query("publish_history", (rows) =>
    rows.select(
      `id, org_id, published_by, start_date, end_date, change_count, published_at, schedule_publish_changes(${CHANGE_COLUMNS})`,
    ),
  );
  if (filter.startDate && filter.endDate) {
    query = query.lte("start_date", filter.endDate).gte("end_date", filter.startDate);
  } else if (filter.since) {
    query = query.gte("published_at", filter.since);
  }
  const { data, error } = await query
    .order("published_at", { ascending: false })
    .limit(MAX_RECENT_HISTORY_ROWS);
  if (error) throw error;
  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    requestId: null,
    request: null,
    recordedBy: row.published_by as string,
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    changeCount: row.change_count as number,
    rows: (row.schedule_publish_changes as ScheduleChangeRow[] | null) ?? [],
    recordedAt: row.published_at as string,
  }));
}

/**
 * Approved requests (item 57b), one set per request. The date-range form keeps
 * a request when any cell it changed falls in the range, as a publish is kept
 * when its period overlaps it.
 */
async function fetchApprovalChangeSets(
  serviceClient: SupabaseClient,
  orgId: string,
  filter: RecentQuery,
): Promise<RecordedChangeSet[]> {
  let query = orgDb(serviceClient, orgId).query("shift_request_changes", (rows) =>
    rows.select(
      `shift_request_id, approved_by, approved_at, ${CHANGE_COLUMNS}, shift_requests!shift_request_changes_shift_request_id_fkey(type, requester_emp_id, target_emp_id, parent_request_id)`,
    ),
  );
  if (filter.startDate && filter.endDate) {
    query = query.gte("date", filter.startDate).lte("date", filter.endDate);
  } else if (filter.since) {
    query = query.gte("approved_at", filter.since);
  }
  const { data, error } = await query
    .order("approved_at", { ascending: false })
    .limit(MAX_RECENT_APPROVAL_CHANGE_ROWS);
  if (error) throw error;

  const sets = new Map<string, RecordedChangeSet>();
  for (const row of (data ?? []) as unknown as Array<
    ScheduleChangeRow & {
      shift_request_id: string;
      approved_by: string | null;
      approved_at: string;
      shift_requests: EmbeddedRequest | EmbeddedRequest[] | null;
    }
  >) {
    const {
      shift_request_id: requestId,
      approved_by,
      approved_at,
      shift_requests: embedded,
      ...change
    } = row;
    // A many-to-one embed is one row; the generated types call it a list.
    const request = Array.isArray(embedded) ? (embedded[0] ?? null) : embedded;
    const set = sets.get(requestId);
    if (set) {
      set.rows.push(change);
      set.changeCount += 1;
      if (change.date < set.startDate) set.startDate = change.date;
      if (change.date > set.endDate) set.endDate = change.date;
      continue;
    }
    sets.set(requestId, {
      id: requestId,
      requestId,
      request: request
        ? {
            requestId,
            type: request.type,
            requesterEmpId: request.requester_emp_id,
            targetEmpId: request.target_emp_id,
            fromCallOff: request.type === "pickup" && request.parent_request_id != null,
          }
        : null,
      recordedBy: approved_by,
      startDate: change.date,
      endDate: change.date,
      changeCount: 1,
      rows: [change],
      recordedAt: approved_at,
    });
  }
  return [...sets.values()];
}

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  const auth = await requireOrgPermissions(
    req,
    parsed.data.orgId,
    (permissions) =>
      permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
  );
  if ("response" in auth) {
    return auth.response;
  }

  if (!parsed.data.since && parsed.data.includeCurrent !== "true") {
    // No prior "last viewed" timestamp means there's no baseline to diff
    // against (e.g. a brand-new user's first visit) — nothing has "changed
    // since" a visit that never happened.
    return NextResponse.json({ entries: [] });
  }

  try {
    const filter: RecentQuery = {
      since: parsed.data.since,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
    };
    const [publishSets, approvalSets] = await Promise.all([
      fetchPublishChangeSets(auth.serviceClient, auth.orgId, filter),
      fetchApprovalChangeSets(auth.serviceClient, auth.orgId, filter),
    ]);
    const changeSets = [...publishSets, ...approvalSets].sort((a, b) =>
      b.recordedAt.localeCompare(a.recordedAt),
    );

    const { showChangeDetails, showPublisher } = auth.scheduleVisibility;
    const [hiddenStaffIds, absenceMask] = await Promise.all([
      fetchHiddenStaffIds(auth),
      resolveAbsenceNameMask(auth.serviceClient, auth.orgId, {
        showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
        userId: auth.actor.id,
      }),
    ]);
    const entries = changeSets.map((set) => {
      const changes = withoutHiddenStaffRows(set.rows, hiddenStaffIds).map((change) =>
        maskPublishChangeRowAbsences(absenceMask, change),
      );
      return {
        id: set.id,
        requestId: set.requestId,
        publishedBy: showPublisher ? set.recordedBy : null,
        startDate: set.startDate,
        endDate: set.endDate,
        changeCount: set.changeCount - (set.rows.length - changes.length),
        changes: toPublishChanges(changes).map((change) => ({
          ...change,
          ...(set.request ? { approvedRequest: set.request } : {}),
          ...(showPublisher ? {} : { updatedBy: null }),
        })),
        // Kept beside the cell changes rather than mixed in: a note carries no
        // cell state, and nothing downstream should have to guess which of the
        // two a change row describes.
        noteChanges: toNotePublishChanges(changes).map((change) =>
          showPublisher ? change : { ...change, updatedBy: null },
        ),
        publishedAt: set.recordedAt,
      };
    });
    // A publish is still a publish with every change hidden; an approval of
    // hidden staff only is nothing this viewer can see.
    const visibleEntries = entries.filter(
      (entry) => entry.requestId === null || entry.changeCount > 0,
    );
    const priorPeriods = await fetchPriorPublishedPeriods(
      auth.serviceClient,
      auth.orgId,
      visibleEntries,
    );

    const flagged = addNewAdditionFlags(visibleEntries, priorPeriods);
    return NextResponse.json({
      entries: showChangeDetails ? flagged : withoutChangeDetails(flagged),
    });
  } catch (error) {
    logger.error(
      { err: error, route: "schedule/publish-history/recent" },
      "Publish history load failed",
    );
    return NextResponse.json(
      { error: "We couldn't load the recent publish history. Refresh and try again." },
      { status: 500 },
    );
  }
}
