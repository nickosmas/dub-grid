import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { render } from "@react-email/components";
import { createClient } from "@supabase/supabase-js";
import { resolveAlertDestination } from "@dubgrid/domain";
import { emailBaseUrl, emailOrgUrl } from "@/lib/email";
import { NotificationEmail, type NotificationEmailDetail } from "@/emails/NotificationEmail";
import {
  isAccountWidePushType,
  isPushEligibleNotificationType,
  sendMobilePushNotifications,
} from "@/features/mobile/server";
import logger from "@/lib/logger";
import { sendResendEmail } from "@/lib/resend";
import { isTransientDbError, withDeliveryRetries } from "@/lib/delivery-retry";
import type { NotificationType } from "@/types";
import { getSupabaseSecretKey, getSupabaseUrl } from "@/lib/supabase-keys";
import { serverEnv } from "@/lib/env.server";
import { mapInBatches } from "@/lib/async-batch";
import { fetchAllRows } from "@/lib/db/shared";
import {
  chunkIds,
  contactChannels,
  loadContactFacts,
  loadContactFactsForUsers,
} from "./contact-eligibility";

export const NOTIFICATION_CATEGORIES: Record<string, string> = {
  // schedule
  shift_change: "schedule",
  schedule_published: "schedule",
  recurring_shift_updated: "schedule",
  shift_series_updated: "schedule",
  schedule_note_published: "schedule",
  recurring_schedules_applied: "schedule",
  // shift_requests
  shift_request_new: "shift_requests",
  shift_request_approved: "shift_requests",
  shift_request_rejected: "shift_requests",
  shift_request_expired: "shift_requests",
  // membership
  invitation_received: "membership",
  invitation_accepted: "membership",
  invitation_revoked: "membership",
  invitation_resent: "membership",
  invitation_expired: "membership",
  membership_removed: "membership",
  admin_permissions_changed: "membership",
  member_dept_changed: "membership",
  // account
  employee_created: "account",
  employee_status_changed: "account",
  employee_profile_changed: "account",
  org_settings_changed: "account",
  org_suspended: "account",
  org_unsuspended: "account",
  // billing
  billing_subscription_changed: "billing",
  billing_payment_failed: "billing",
  billing_payment_succeeded: "billing",
  billing_trial_ending_soon: "billing",
  billing_trial_expired: "billing",
  billing_access_locked: "billing",
  // security
  security_email_changed: "security",
  security_password_changed: "security",
  security_mfa_changed: "security",
  security_new_device: "security",
  security_session_revoked: "security",
  security_team_changed: "security",
  platform_weekly_summary: "security",
  platform_job_problem: "security",
  // system
  impersonation_start: "system",
  impersonation_end: "system",
  system: "system",
  // platform / gridmaster (org lifecycle events, written directly by the
  // notify_gridmasters_of_org_event DB trigger; mapped here for parity)
  org_created: "platform",
  org_trial_started: "platform",
  org_archived: "platform",
  org_restored: "platform",
  org_subscription_converted: "platform",
  org_subscription_canceled: "platform",
  org_payment_failed: "platform",
};

/**
 * Default email-channel state per category when a user has no
 * notification_preferences row yet. In-app is always true by default.
 * Security and billing default to email-on because they are time-sensitive.
 */
const DEFAULT_EMAIL_ENABLED: Record<string, boolean> = {
  schedule: false,
  shift_requests: false,
  membership: false,
  account: false,
  billing: true,
  security: true,
  system: false,
  platform: false,
};

/** Max emails per user per hour (throttle) */
const MAX_EMAILS_PER_HOUR = 10;
/**
 * Security alerts draw on their own hourly budget, so a burst of schedule or
 * request mail can never suppress a sign-in or two-factor warning.
 */
const MAX_SECURITY_EMAILS_PER_HOUR = 20;

/**
 * Push data carries the alert's metadata for routing, but a push payload is
 * capped at 4 KB, so the Before and After a shift change keeps for Alerts
 * (item 63) stays out of it.
 */
function pushData(
  notificationId: string | null,
  type: string,
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  const { changes: _changes, ...routing } = metadata;
  return { notificationId, type, ...routing };
}

function getServiceClient() {
  const url = getSupabaseUrl();
  const key = getSupabaseSecretKey();
  if (!url || !key) throw new Error("Supabase env vars not configured");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface SendNotificationOptions {
  /**
   * Whether to write an in-app row. Default true.
   *
   * Set false for actor-initiated alerts that exist for out-of-band security
   * value only — a "you just signed in" row in the inbox of the user who just
   * signed in is pure noise. Email + push (which still reach out-of-band
   * channels) continue to fire.
   */
  writeInApp?: boolean;
  /**
   * One email per key. Set for alerts about a single event that can be
   * reported more than once, such as two concurrent reports of one sign-in.
   */
  dedupeKey?: string;
  /**
   * The email's own layout, for alerts whose facts read better as labeled
   * lines than as the one sentence push and the inbox need.
   */
  email?: {
    /** Stands in for the message, when the details carry part of it. */
    intro?: string;
    details?: NotificationEmailDetail[];
    closing?: string;
    /** A path inside the organization; defaults to where the alert itself goes. */
    action?: { label: string; href: string };
  };
}

/**
 * Create a notification and optionally send an email.
 * Should be called from server-side code (API routes, server actions).
 * Only someone who can still sign in is pushed or emailed (contact-eligibility.ts).
 */
export async function sendNotification(
  userId: string,
  orgId: string | null,
  type: NotificationType,
  title: string,
  message: string,
  metadata: Record<string, unknown> = {},
  options: SendNotificationOptions = {},
): Promise<void> {
  const supabase = getServiceClient();
  const category = NOTIFICATION_CATEGORIES[type] ?? "system";
  // A security alert is about the DubGrid sign-in, which no organization owns.
  const orgScopedId = category === "security" ? null : orgId;
  const channels = contactChannels(await loadContactFacts(supabase, userId, orgScopedId), {
    orgScoped: orgScopedId !== null,
  });
  const writeInApp = options.writeInApp !== false && channels.inApp;

  // 1. Create the in-app notification unless the caller opted out.
  let insertedNotificationId: string | null = null;
  if (writeInApp) {
    const { data: insertedNotification, error: insertError } = await withDeliveryRetries(
      async () =>
        await supabase
          .from("notifications")
          .insert({
            user_id: userId,
            org_id: orgId,
            type,
            channel: "in_app",
            category,
            title,
            message,
            metadata,
          })
          .select("id")
          .maybeSingle(),
      ({ value, error }) => error !== undefined || isTransientDbError(value?.error),
    );
    if (insertError) {
      logger.error({ error: insertError, type, userId }, "Failed to create notification");
    } else {
      insertedNotificationId = insertedNotification?.id ?? null;
    }
  }

  if (channels.push && isPushEligibleNotificationType(type)) {
    await sendMobilePushNotifications(
      userId,
      orgId,
      {
        title,
        body: message,
        data: pushData(insertedNotificationId, type, metadata),
      },
      { accountWide: isAccountWidePushType(type) },
    );
  }

  if (!channels.email) return;

  // 2. Check user preferences for email
  const { data: prefs, error: prefsError } = await withDeliveryRetries(
    async () =>
      await supabase
        .from("notification_preferences")
        .select("prefs")
        .eq("user_id", userId)
        .maybeSingle(),
    ({ value, error }) => error !== undefined || isTransientDbError(value?.error),
  );
  // They may have turned this email off, so an unread choice sends none.
  if (prefsError && category !== "security") {
    logger.error({ error: prefsError, userId, type }, "Couldn't read email preferences");
    return;
  }

  const userPrefs = prefs?.prefs as Record<string, { in_app?: boolean; email?: boolean }> | null;
  // Security alerts are always on, whatever an older save may have stored.
  const emailEnabled =
    category === "security" ||
    (userPrefs?.[category]?.email ?? DEFAULT_EMAIL_ENABLED[category] ?? false);

  if (!emailEnabled) return;

  // 3. Throttle check — max emails per hour.
  // Filter on metadata.email_sent so the counter ignores rows that don't
  // represent a successful Resend delivery. Today every channel='email' row
  // is written only after a successful send (so the filter is redundant),
  // but pinning the contract here means a future change to also record
  // failed attempts won't silently poison the throttle.
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const isSecurity = category === "security";
  const sentThisHour = supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("channel", "email")
    .eq("metadata->>email_sent", "true")
    .gte("created_at", oneHourAgo);
  // Security emails are about the account, so their cap spans organizations;
  // any other cap is per organization, so a busy one can't silence another's
  // emails to someone in both (F-209).
  const { count } = await (isSecurity
    ? sentThisHour.eq("category", "security")
    : orgId
      ? sentThisHour.neq("category", "security").eq("org_id", orgId)
      : sentThisHour.neq("category", "security").is("org_id", null));

  if ((count ?? 0) >= (isSecurity ? MAX_SECURITY_EMAILS_PER_HOUR : MAX_EMAILS_PER_HOUR)) {
    logger.info({ userId, type }, "Email throttled — max hourly limit reached");
    return;
  }

  if (options.dedupeKey) {
    const { data: alreadySent } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("channel", "email")
      .eq("metadata->>dedupe_key", options.dedupeKey)
      .limit(1);
    if ((alreadySent ?? []).length > 0) return;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name")
    .eq("id", userId)
    .maybeSingle();
  const record = await sendAlertEmail(supabase, {
    userId,
    orgId,
    type,
    category,
    title,
    message,
    metadata,
    email: options.email,
    dedupeKey: options.dedupeKey,
    firstName: (profile?.first_name as string | null | undefined) ?? null,
    context: await getEmailContext(supabase, orgId, category),
  });
  if (record) await supabase.from("notifications").insert(record);
}

/** One person's alert in `sendNotificationsToMany`. */
export interface BulkNotification {
  userId: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  email?: SendNotificationOptions["email"];
}

/** How many people's push and email go out at once. */
const BULK_SEND_CONCURRENCY = 8;

/**
 * `sendNotification` for many people in one organization: the same channels,
 * preferences and hourly limit, read with one query each rather than a chain
 * per person, and the in-app rows written in one insert (F-146). Push and the
 * email itself still go per person, a few at a time. One alert per person;
 * not for security alerts, which have their own budget and no organization.
 */
export async function sendNotificationsToMany(
  orgId: string,
  type: NotificationType,
  items: BulkNotification[],
): Promise<void> {
  const category = NOTIFICATION_CATEGORIES[type] ?? "system";
  if (category === "security") throw new Error("Security alerts are sent one at a time");
  const userIds = items.map((item) => item.userId);
  if (new Set(userIds).size !== userIds.length) {
    throw new Error("sendNotificationsToMany takes one alert per person");
  }
  if (items.length === 0) return;

  const supabase = getServiceClient();
  const facts = await loadContactFactsForUsers(supabase, userIds, orgId);
  const channelsFor = new Map(
    userIds.map((id) => [
      id,
      contactChannels(facts ? (facts.get(id) ?? null) : null, { orgScoped: true }),
    ]),
  );

  const notificationIdFor = await insertInAppRows(
    supabase,
    orgId,
    type,
    category,
    items.filter((item) => channelsFor.get(item.userId)?.inApp),
  );

  const emailUsers = userIds.filter((id) => channelsFor.get(id)?.email);
  const emailing = await loadEmailReaders(supabase, orgId, category, emailUsers);

  const records = await mapInBatches(items, BULK_SEND_CONCURRENCY, async (item) => {
    const channels = channelsFor.get(item.userId)!;
    const metadata = item.metadata ?? {};
    if (channels.push && isPushEligibleNotificationType(type)) {
      await sendMobilePushNotifications(
        item.userId,
        orgId,
        {
          title: item.title,
          body: item.message,
          data: pushData(notificationIdFor.get(item.userId) ?? null, type, metadata),
        },
        { accountWide: isAccountWidePushType(type) },
      );
    }
    if (!emailing.readers.has(item.userId)) return null;
    return sendAlertEmail(supabase, {
      userId: item.userId,
      orgId,
      type,
      category,
      title: item.title,
      message: item.message,
      metadata,
      email: item.email,
      firstName: emailing.firstNames.get(item.userId) ?? null,
      context: emailing.context,
    });
  });

  const sent = records.filter((record): record is Record<string, unknown> => record !== null);
  if (sent.length > 0) {
    const { error } = await supabase.from("notifications").insert(sent);
    if (error) logger.error({ error, orgId, type }, "Failed to record sent alert emails");
  }
}

async function insertInAppRows(
  supabase: ReturnType<typeof getServiceClient>,
  orgId: string,
  type: NotificationType,
  category: string,
  items: BulkNotification[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (items.length === 0) return ids;
  const { data, error } = await supabase
    .from("notifications")
    .insert(
      items.map((item) => ({
        user_id: item.userId,
        org_id: orgId,
        type,
        channel: "in_app",
        category,
        title: item.title,
        message: item.message,
        metadata: item.metadata ?? {},
      })),
    )
    .select("id, user_id");
  if (error) {
    logger.error({ error, type, orgId }, "Failed to create notifications");
    return ids;
  }
  for (const row of (data ?? []) as { id: string; user_id: string }[]) ids.set(row.user_id, row.id);
  return ids;
}

/**
 * Who among `userIds` gets this alert by email: their preference allows it
 * and they are under the hourly limit. With their first names and the
 * organization's line, read once.
 */
async function loadEmailReaders(
  supabase: ReturnType<typeof getServiceClient>,
  orgId: string,
  category: string,
  userIds: string[],
): Promise<{
  readers: Set<string>;
  firstNames: Map<string, string | null>;
  context: EmailContext;
}> {
  const readers = new Set<string>();
  const firstNames = new Map<string, string | null>();
  if (userIds.length === 0) return { readers, firstNames, context: null };

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [prefRows, sentRows, profileRows, context] = await Promise.all([
    Promise.all(
      chunkIds(userIds).map(async (ids) => ({
        ids,
        ...(await withDeliveryRetries(
          async () =>
            await supabase
              .from("notification_preferences")
              .select("user_id, prefs")
              .in("user_id", ids),
          ({ value, error }) => error !== undefined || isTransientDbError(value?.error),
        )),
      })),
    ),
    Promise.all(
      chunkIds(userIds).map((ids) =>
        fetchAllRows<{ user_id: string }>((from, to) =>
          supabase
            .from("notifications")
            .select("id, user_id")
            .in("user_id", ids)
            .eq("channel", "email")
            .eq("metadata->>email_sent", "true")
            .neq("category", "security")
            .eq("org_id", orgId)
            .gte("created_at", oneHourAgo)
            .order("id")
            .range(from, to),
        ).catch((error: unknown) => {
          // As one at a time: an unread count lets the email go.
          logger.error({ error, orgId }, "Couldn't read this hour's alert emails");
          return [];
        }),
      ),
    ),
    Promise.all(
      chunkIds(userIds).map((ids) =>
        supabase.from("profiles").select("id, first_name").in("id", ids),
      ),
    ),
    getEmailContext(supabase, orgId, category),
  ]);

  const prefsFor = new Map<string, Record<string, { email?: boolean }> | null>();
  // They may have turned this email off, so an unread choice sends none.
  const unread = new Set<string>();
  for (const page of prefRows) {
    if (page.error) {
      logger.error({ error: page.error, orgId, category }, "Couldn't read email preferences");
      page.ids.forEach((id) => unread.add(id));
    }
    for (const row of (page.data ?? []) as { user_id: string; prefs: unknown }[]) {
      prefsFor.set(row.user_id, row.prefs as Record<string, { email?: boolean }> | null);
    }
  }
  const sentThisHour = new Map<string, number>();
  for (const row of sentRows.flat()) {
    sentThisHour.set(row.user_id, (sentThisHour.get(row.user_id) ?? 0) + 1);
  }
  for (const page of profileRows) {
    for (const row of (page.data ?? []) as { id: string; first_name: string | null }[]) {
      firstNames.set(row.id, row.first_name ?? null);
    }
  }

  for (const id of userIds) {
    if (unread.has(id)) continue;
    const enabled = prefsFor.get(id)?.[category]?.email ?? DEFAULT_EMAIL_ENABLED[category] ?? false;
    if (!enabled) continue;
    if ((sentThisHour.get(id) ?? 0) >= MAX_EMAILS_PER_HOUR) {
      logger.info({ userId: id, category }, "Email throttled — max hourly limit reached");
      continue;
    }
    readers.add(id);
  }
  return { readers, firstNames, context };
}

type EmailContext = Awaited<ReturnType<typeof getEmailContext>>;

/**
 * Renders and sends one alert email, and returns the row that records it for
 * the hourly throttle, or null when nothing was sent. Never throws.
 */
async function sendAlertEmail(
  supabase: ReturnType<typeof getServiceClient>,
  input: {
    userId: string;
    orgId: string | null;
    type: NotificationType;
    category: string;
    title: string;
    message: string;
    metadata: Record<string, unknown>;
    email?: SendNotificationOptions["email"];
    dedupeKey?: string;
    firstName: string | null;
    context: EmailContext;
  },
): Promise<Record<string, unknown> | null> {
  const { userId, orgId, type, category, title, message, metadata, context } = input;
  const resendKey = serverEnv?.RESEND_API_KEY;
  if (!resendKey) {
    logger.warn("RESEND_API_KEY not configured — skipping email notification");
    return null;
  }

  try {
    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
    const address = authUser?.user?.email;
    if (!address) return null;

    const action = input.email?.action ?? resolveAlertDestination({ type, metadata });
    const html = await render(
      createElement(NotificationEmail, {
        title,
        message: input.email?.intro ?? message,
        details: input.email?.details,
        closing: input.email?.closing,
        logoUrl: emailBaseUrl(),
        context: context?.line,
        alwaysOn: category === "security",
        action:
          action && context?.slug
            ? { label: action.label, href: `${emailOrgUrl(context.slug)}${action.href}` }
            : undefined,
        firstName: input.firstName,
      }),
    );

    await sendResendEmail({
      apiKey: resendKey,
      from: "DubGrid <notifications@dubgrid.com>",
      to: address,
      subject: context?.subjectPrefix ? `${context.subjectPrefix}: ${title}` : title,
      html,
      idempotencyKey: randomUUID(),
      orgId,
    });

    // Recorded for the throttle, read and archived so it never surfaces in
    // the bell or inbox; the per-hour count ignores both.
    const nowIso = new Date().toISOString();
    return {
      user_id: userId,
      org_id: orgId,
      type,
      channel: "email",
      category,
      title,
      message,
      metadata: {
        ...metadata,
        email_sent: true,
        ...(input.dedupeKey ? { dedupe_key: input.dedupeKey } : {}),
      },
      read_at: nowIso,
      archived_at: nowIso,
    };
  } catch (err) {
    logger.error({ error: err, userId, type }, "Failed to send email notification");
    return null;
  }
}

/**
 * Names the organization a notification came from. Security alerts are about
 * the DubGrid sign-in, which no organization owns, so they name it only as
 * where the user was signed in, and keep it out of the subject.
 */
async function getEmailContext(
  supabase: ReturnType<typeof getServiceClient>,
  orgId: string | null,
  category: string,
): Promise<{ line: string; subjectPrefix: string | null; slug: string | null } | null> {
  if (!orgId) return null;
  const { data } = await supabase
    .from("organizations")
    .select("name, slug")
    .eq("id", orgId)
    .maybeSingle();
  const slug = typeof data?.slug === "string" && data.slug ? data.slug : null;
  const orgName = typeof data?.name === "string" && data.name.trim() ? data.name.trim() : null;
  if (!orgName) return null;
  return { line: orgName, subjectPrefix: category === "security" ? null : orgName, slug };
}
