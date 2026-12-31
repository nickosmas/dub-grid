import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { fetchHiddenStaffIds, requireOrgPermissions } from "@/app/api/shared/permissions";
import { withoutHiddenStaffRows } from "@dubgrid/data-access";
import { apiErrorResponse } from "@/lib/error-handling";
import {
  toNotePublishChanges,
  toPublishChanges,
  withoutChangeDetails,
  type ScheduleChangeRow,
} from "@/lib/db/publish-history";
import { withEveryPublishChange } from "@/lib/server/embedded-publish-changes";
import {
  maskPublishChangeRowAbsences,
  resolveAbsenceNameMask,
} from "@/lib/server/absence-visibility";
import { withNewAdditionFlags } from "./_lib/new-additions";

const CHANGE_COLUMNS =
  "emp_id, date, kind, from_state, to_state, from_absence_type_id, to_absence_type_id, updated_by, from_custom_start, from_custom_end, to_custom_start, to_custom_end, shift_changes:schedule_shift_changes(item, shift_key, kind, from_item, to_item)";

const querySchema = z.object({
  orgId: z.guid(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  // Optional: scopes to publish events whose [start_date, end_date] range
  // overlaps this window, matching mobile's fetchMobilePublishHistoryRows
  // (packages/data-access/src/mobile.ts). Omit for the unbounded, most-recent
  // pagination existing callers (PublishHistoryPanel) already rely on.
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
});

export const dynamic = "force-dynamic";

function formatProfileName(profile: {
  first_name: string | null;
  last_name: string | null;
}): string {
  return [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim();
}

export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  // Who published what, and the per-employee breakdown of every change, is a
  // management record rather than part of seeing your own schedule. Staff keep
  // the "published just now" banner (publish-history/recent) and the grid's
  // published-range check (published-ranges), which are separate routes.
  // canViewDashboardAnalytics is authz's derived "holds some management
  // capability" flag, so every scheduler, publisher, approver and staff manager
  // keeps this, and READ_ONLY_PERMS does not.
  const auth = await requireOrgPermissions(
    req,
    parsed.data.orgId,
    (permissions) =>
      permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewDashboardAnalytics,
  );
  if ("response" in auth) {
    return auth.response;
  }

  try {
    const limit = parsed.data.limit ?? 20;
    const offset = parsed.data.offset ?? 0;
    let query = orgDb(auth.serviceClient, auth.orgId)
      .query("publish_history", (rows) =>
        rows.select(
          `id, published_by, start_date, end_date, change_count, published_at, schedule_publish_changes(${CHANGE_COLUMNS})`,
        ),
      )
      .order("published_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (parsed.data.startDate) {
      query = query.gte("end_date", parsed.data.startDate);
    }
    if (parsed.data.endDate) {
      query = query.lte("start_date", parsed.data.endDate);
    }
    // Independent of the history rows, so read alongside them (F-149).
    const [{ data, error }, hiddenStaffIds, absenceMask] = await Promise.all([
      query,
      fetchHiddenStaffIds(auth),
      resolveAbsenceNameMask(auth.serviceClient, auth.orgId, {
        showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
        userId: auth.actor.id,
      }),
    ]);
    if (error) {
      throw error;
    }

    const publishes = (data ?? []) as unknown as {
      id: string;
      published_by: string;
      start_date: string;
      end_date: string;
      change_count: number;
      schedule_publish_changes: ScheduleChangeRow[];
      published_at: string;
    }[];
    const rows = await withEveryPublishChange(
      auth.serviceClient,
      auth.orgId,
      publishes,
      CHANGE_COLUMNS,
    );
    // An approver or staff manager who neither edits nor publishes reads this
    // too, so the organization's choice for staff applies to them (item 46f).
    const { showChangeDetails, showPublisher } = auth.scheduleVisibility;
    const publisherIds = showPublisher ? [...new Set(rows.map((row) => row.published_by))] : [];
    const publisherNames = new Map<string, string>();

    if (publisherIds.length > 0) {
      for (const profile of await fetchAccountNames(auth.serviceClient, publisherIds)) {
        const name = formatProfileName(profile);
        if (name) {
          publisherNames.set(profile.id, name);
        }
      }
    }

    const entries = rows.map((row) => {
      // A hidden person's changes leave the list and its count alike.
      const changes = withoutHiddenStaffRows(row.schedule_publish_changes, hiddenStaffIds).map(
        (change) => maskPublishChangeRowAbsences(absenceMask, change),
      );
      return {
        id: row.id,
        publishedBy: showPublisher ? row.published_by : null,
        publishedByName: showPublisher ? (publisherNames.get(row.published_by) ?? "Unknown") : null,
        startDate: row.start_date,
        endDate: row.end_date,
        changeCount: row.change_count - (row.schedule_publish_changes.length - changes.length),
        changes: toPublishChanges(changes).map((change) =>
          showPublisher ? change : { ...change, updatedBy: null },
        ),
        // Notes are counted in change_count, so the panel needs them to explain
        // a publish that changed nothing else.
        noteChanges: toNotePublishChanges(changes).map((change) =>
          showPublisher ? change : { ...change, updatedBy: null },
        ),
        publishedAt: row.published_at,
      };
    });
    // Show on grid hands one of these to the grid, which must tell a
    // period's first publication from later additions to it.
    const flagged = await withNewAdditionFlags(auth.serviceClient, auth.orgId, entries);
    return NextResponse.json({
      entries: showChangeDetails ? flagged : withoutChangeDetails(flagged),
    });
  } catch (error) {
    return apiErrorResponse(error, "Couldn't load publish history. Refresh and try again.");
  }
}
