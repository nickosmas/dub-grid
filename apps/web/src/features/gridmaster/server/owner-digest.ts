import type { SupabaseClient } from "@supabase/supabase-js";
import { successionFrom } from "../succession";
import { formatOwnerMoment, notifyOwners } from "./owner-alerts";

const DAY_MS = 86_400_000;
const MONDAY = 1;

/** What the weekly summary counts, in the order it lists them. */
const SUMMARY_LINES: { label: string; actions: string[] }[] = [
  { label: "Organizations created", actions: ["org.created"] },
  { label: "Organizations suspended", actions: ["org.suspended"] },
  { label: "Organizations archived", actions: ["org.archived"] },
  {
    label: "Organizations deleted",
    actions: ["org.purged", "org.deleted", "organization.deleted"],
  },
  { label: "New subscriptions", actions: ["billing.subscription_created"] },
  { label: "Canceled subscriptions", actions: ["billing.subscription_canceled"] },
  { label: "Failed payments", actions: ["billing.payment_failed"] },
  { label: "Impersonations", actions: ["impersonation.started"] },
  { label: "Data exports", actions: ["org.exported"] },
  { label: "Two-factor resets", actions: ["user.mfa_reset"] },
  {
    label: "Team changes",
    actions: [
      "gridmaster_team.added",
      "gridmaster_team.role_changed",
      "gridmaster_team.deactivated",
      "gridmaster_team.reactivated",
      "gridmaster_team.removed",
      "gridmaster_account.promoted",
      "gridmaster_account.demoted",
      "gridmaster_account.deactivated",
      "gridmaster_account.reactivated",
    ],
  },
];

async function remindOfRequest(db: SupabaseClient): Promise<boolean> {
  const { data, error } = await db
    .from("platform_succession")
    .select("successor_id, requested_at")
    .maybeSingle();
  if (error) throw error;
  const succession = successionFrom(data);
  if (!succession?.availableAt) return false;

  const account = await db.auth.admin.getUserById(succession.successorId);
  if (account.error) throw account.error;
  const who = account.data.user?.email ?? "Your successor";
  const waiting = Date.now() < Date.parse(succession.availableAt);
  const message = waiting
    ? `${who} is waiting to become an Owner and can take over on ${formatOwnerMoment(succession.availableAt)}, unless an Owner refuses.`
    : `${who} can now become an Owner at any time.`;
  const closing = "To refuse, open Team in Gridmaster.";
  await notifyOwners(db, {
    type: "security_team_changed",
    title: "Someone asked to become an Owner",
    message: `${message} ${closing}`,
    metadata: { event: "gridmaster_succession.reminder" },
    email: { intro: message, closing },
  });
  return true;
}

async function sendWeeklySummary(db: SupabaseClient, now: Date): Promise<void> {
  const since = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const counts = await Promise.all(
    SUMMARY_LINES.map(async ({ label, actions }) => {
      const { count, error } = await db
        .from("audit_log")
        .select("id", { count: "exact", head: true })
        .in("action", actions)
        .gte("created_at", since);
      if (error) throw error;
      return { label, value: count ?? 0 };
    }),
  );
  const happened = counts.filter((line) => line.value > 0);
  const intro =
    happened.length > 0
      ? "Here is what happened in Gridmaster over the last seven days."
      : "Nothing to report from the last seven days.";
  await notifyOwners(db, {
    type: "platform_weekly_summary",
    title: "Your week in Gridmaster",
    message:
      happened.length > 0
        ? `${happened.map((line) => `${line.label}: ${line.value}`).join(". ")}.`
        : intro,
    email: {
      intro,
      details: happened.map((line) => ({ label: line.label, value: String(line.value) })),
    },
  });
}

/**
 * The Owners' share of the daily job: a waiting request to become an Owner is
 * repeated every day, and Mondays bring the week's summary.
 */
export async function runOwnerDigest(
  db: SupabaseClient,
  now: Date,
): Promise<{ reminded: boolean; summary: boolean }> {
  const reminded = await remindOfRequest(db);
  const summary = now.getUTCDay() === MONDAY;
  if (summary) await sendWeeklySummary(db, now);
  return { reminded, summary };
}
