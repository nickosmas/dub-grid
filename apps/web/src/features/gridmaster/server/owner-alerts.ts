import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformStaffRole } from "@dubgrid/authz";
import logger from "@/lib/logger";
import { titleCase } from "@/lib/audit/details";

type TeamEvent = {
  action: string;
  actor: { email?: string | null };
  details: Record<string, unknown>;
};

const text = (value: unknown) => (typeof value === "string" && value ? value : null);

/** What an Owner is told about a change to the team, or null for anything else. */
export function describeTeamEvent({ action, actor, details }: TeamEvent): string | null {
  const by = actor.email ?? "Someone on the team";
  const target = text(details.targetEmail) ?? "a team member";
  const role = text(details.toRole);
  switch (action) {
    case "gridmaster_account.promoted":
      return `${by} made ${target} an Owner.`;
    case "gridmaster_account.demoted":
      return `${by} removed ${target} as an Owner.`;
    case "gridmaster_account.deactivated":
    case "gridmaster_team.deactivated":
      return `${by} deactivated ${target}.`;
    case "gridmaster_account.reactivated":
    case "gridmaster_team.reactivated":
      return `${by} reactivated ${target}.`;
    case "gridmaster_team.added":
      return `${by} added ${target} to the team${role ? ` as ${titleCase(role)}` : ""}.`;
    case "gridmaster_team.role_changed":
      return `${by} changed ${target}'s access${role ? ` to ${titleCase(role)}` : ""}.`;
    case "gridmaster_team.removed":
      return `${by} removed ${target} from the team.`;
    case "gridmaster_team.limit_reached":
      return `${by} reached the hourly limit for high-impact changes.`;
    case "gridmaster_succession.named":
      return `${by} named ${target} as the successor.`;
    case "gridmaster_succession.cleared":
      return `${by} removed ${target} as the successor.`;
    case "gridmaster_succession.requested":
      return `${target} asked to become an Owner.`;
    case "gridmaster_succession.withdrawn":
      return `${target} withdrew their request to become an Owner.`;
    case "gridmaster_succession.refused":
      return `${by} refused ${target}'s request to become an Owner.`;
    case "gridmaster_succession.completed":
      return `${target} is now an Owner.`;
    default:
      return null;
  }
}

/** A moment as an email states it, with its time zone. */
export function formatOwnerMoment(value: string): string {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function closingFor({ action, details }: TeamEvent): string {
  if (action === "gridmaster_succession.requested") {
    return `They can take over on ${text(details.availableAt) ?? "the seventh day"}, unless an Owner refuses. To refuse, open Team in Gridmaster.`;
  }
  return "If you didn't expect this, open Team in Gridmaster now.";
}

function titleFor(action: string): string {
  if (action === "gridmaster_team.limit_reached") return "Hourly limit reached";
  if (action === "gridmaster_succession.requested") return "Someone asked to become an Owner";
  return "Your Gridmaster team changed";
}

type OwnerNotice = {
  type: "security_team_changed" | "platform_weekly_summary" | "platform_job_problem";
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  email?: { intro?: string; details?: { label: string; value: string }[]; closing?: string };
};

async function sendToAccounts(
  userIds: readonly string[],
  { type, title, message, metadata = {}, email }: OwnerNotice,
): Promise<void> {
  // Loaded only when something is sent: every audited route imports this file.
  const { sendNotification } = await import("@/features/notifications/server/sender");
  await Promise.all(
    [...new Set(userIds)].map((userId) =>
      sendNotification(userId, null, type, title, message, metadata, { email }),
    ),
  );
}

async function activeOwnerIds(serviceClient: SupabaseClient): Promise<string[]> {
  const { data, error } = await serviceClient
    .from("platform_leads")
    .select("user_id, account:profiles!platform_leads_user_id_fkey!inner(deactivated_at)")
    .eq("role", "owner")
    .is("account.deactivated_at", null);
  if (error) throw error;
  return (data ?? []).map((owner) => owner.user_id as string);
}

/** Tells every active Owner, by alert and by email. */
export async function notifyOwners(
  serviceClient: SupabaseClient,
  notice: OwnerNotice,
): Promise<void> {
  await sendToAccounts(await activeOwnerIds(serviceClient), notice);
}

/** Tells every active Owner and everyone active in the role whose work it is. */
export async function notifyPlatformTeam(
  serviceClient: SupabaseClient,
  role: PlatformStaffRole,
  notice: OwnerNotice,
): Promise<void> {
  const { data, error } = await serviceClient
    .from("platform_role_assignments")
    .select(
      "user_id, account:profiles!platform_role_assignments_user_id_fkey!inner(deactivated_at)",
    )
    .eq("role", role)
    .is("revoked_at", null)
    .is("account.deactivated_at", null);
  if (error) throw error;
  await sendToAccounts(
    [...(await activeOwnerIds(serviceClient)), ...(data ?? []).map((row) => row.user_id as string)],
    notice,
  );
}

/**
 * Tells every Owner about a team change, the one who made it included: if their
 * account is being used by someone else, this is how they find out. Sent once
 * the response is out, and never fails the change it describes.
 */
export function alertOwnersOfTeamEvent(serviceClient: SupabaseClient, event: TeamEvent): void {
  const message = describeTeamEvent(event);
  if (!message) return;
  after(async () => {
    try {
      const closing = closingFor(event);
      await notifyOwners(serviceClient, {
        type: "security_team_changed",
        title: titleFor(event.action),
        message: `${message} ${closing}`,
        metadata: { event: event.action },
        email: { intro: message, closing },
      });
    } catch (error) {
      logger.error({ error, action: event.action }, "Owner alert failed");
    }
  });
}
