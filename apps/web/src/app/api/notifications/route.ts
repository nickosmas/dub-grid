import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRequestSupabaseClient, requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import {
  countUnreadSandboxNotifications,
  fetchSandboxNotifications,
  markSandboxNotificationsRead,
  sandboxOrgIdOf,
} from "@/features/notifications/server/sandbox-inbox";
import { mapNotificationRow } from "@/features/notifications/server/map-row";
import { API_ERRORS } from "@dubgrid/client-errors";

const searchSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  includeNotifications: z.enum(["0", "1"]).optional(),
});

const patchSchema = z
  .object({
    notificationId: z.guid().optional(),
    markAll: z.boolean().optional(),
  })
  .refine((value) => value.markAll === true || typeof value.notificationId === "string", {
    message: "notificationId or markAll is required",
  });

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedUserWithClaims(req);
    if ("response" in auth) {
      return auth.response;
    }

    const parsed = searchSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const includeNotifications = parsed.data.includeNotifications === "1";
    // The viewer's own alerts are no part of the organization they are viewing.
    if (auth.claims.viewing_organization === true) {
      return NextResponse.json({
        unreadCount: 0,
        notifications: includeNotifications ? [] : undefined,
      });
    }
    const sandboxOrgId = sandboxOrgIdOf(auth.claims);
    if (sandboxOrgId) {
      const inbox = { orgId: sandboxOrgId, userId: auth.user.id };
      const [unreadCount, rows] = await Promise.all([
        countUnreadSandboxNotifications(inbox),
        includeNotifications ? fetchSandboxNotifications(inbox, parsed.data) : undefined,
      ]);
      return NextResponse.json({ unreadCount, notifications: rows?.map(mapNotificationRow) });
    }

    const supabase = createRequestSupabaseClient(req);

    const unreadCountPromise = supabase.rpc("get_unread_notification_count");
    const notificationsPromise = includeNotifications
      ? supabase.rpc("get_notifications", {
          p_limit: parsed.data.limit ?? 20,
          p_offset: parsed.data.offset ?? 0,
        })
      : Promise.resolve({ data: null, error: null });

    const [unreadCountResult, notificationsResult] = await Promise.all([
      unreadCountPromise,
      notificationsPromise,
    ]);

    if (unreadCountResult.error) throw unreadCountResult.error;
    if (notificationsResult.error) throw notificationsResult.error;

    return NextResponse.json({
      unreadCount: (unreadCountResult.data as number | null) ?? 0,
      notifications: includeNotifications
        ? ((notificationsResult.data ?? []) as Record<string, unknown>[]).map(mapNotificationRow)
        : undefined,
    });
  } catch (error) {
    logger.error({ error }, "notifications GET failed");
    return NextResponse.json(
      { error: "We couldn't load your alerts. Refresh and try again." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requireAuthenticatedUserWithClaims(req);
    if ("response" in auth) {
      return auth.response;
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const sandboxOrgId = sandboxOrgIdOf(auth.claims);
    if (sandboxOrgId) {
      await markSandboxNotificationsRead(
        { orgId: sandboxOrgId, userId: auth.user.id },
        parsed.data.markAll ? null : parsed.data.notificationId!,
      );
      return NextResponse.json({ success: true });
    }

    const supabase = createRequestSupabaseClient(req);
    if (parsed.data.markAll) {
      const result = await supabase.rpc("mark_all_notifications_read");
      if (result.error) throw result.error;
      return NextResponse.json({ success: true });
    }

    const result = await supabase.rpc("mark_notification_read", {
      p_notification_id: parsed.data.notificationId,
    });
    if (result.error) throw result.error;

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "notifications PATCH failed");
    return NextResponse.json(
      { error: "We couldn't save your notification settings. Try again." },
      { status: 500 },
    );
  }
}
