import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { createElement } from "react";
import { render } from "@react-email/components";
import { INVITATION_LIFETIME_MS } from "@dubgrid/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TEAM_INVITE_SUBJECT, TeamInviteEmail } from "@/emails/TeamInviteEmail";
import { getInvitationEmailConfig } from "@/features/mobile/server/invitation-email";
import { emailBaseUrl, emailOrgUrl, sanitizeHeaderValue } from "@/lib/email";
import logger from "@/lib/logger";
import { readLivePlatformAccess } from "@/lib/platform-team";
import { sendResendEmail } from "@/lib/resend";

export interface TeamInvitation {
  userId: string;
  email: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Emails a link that sets the account's first password. A new one replaces the
 * last. False when the email didn't go out; the invitation can be sent again.
 */
export async function sendTeamInvitation(
  db: SupabaseClient,
  { userId, email, sentBy }: TeamInvitation & { sentBy: string },
): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  const { error } = await db.from("platform_team_invitations").upsert({
    user_id: userId,
    email: email.toLowerCase(),
    token_hash: hashToken(token),
    expires_at: new Date(Date.now() + INVITATION_LIFETIME_MS).toISOString(),
    sent_at: new Date().toISOString(),
    sent_by: sentBy,
  });
  if (error) throw error;

  try {
    const config = await getInvitationEmailConfig();
    if (!config) return false;
    await sendResendEmail({
      apiKey: config.apiKey,
      from: config.from,
      to: email,
      subject: sanitizeHeaderValue(TEAM_INVITE_SUBJECT),
      html: await render(
        createElement(TeamInviteEmail, {
          joinUrl: `${emailOrgUrl("gridmaster")}/auth/join?token=${token}`,
          logoUrl: emailBaseUrl(),
        }),
      ),
    });
    return true;
  } catch (failure) {
    logger.error({ err: failure }, "team invitation email failed");
    return false;
  }
}

/** When each waiting invitation runs out, by account. */
export async function readTeamInvitationDeadlines(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, string>> {
  const { data, error } = await db
    .from("platform_team_invitations")
    .select("user_id, expires_at")
    .in("user_id", userIds);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.user_id as string, row.expires_at as string]));
}

/**
 * The account a link may set the first password for. Null once it ran out, the
 * person left the team or was deactivated, their email changed, or they have
 * signed in: from then on the link would reset a password somebody uses.
 */
export async function findTeamInvitation(
  db: SupabaseClient,
  token: string,
): Promise<TeamInvitation | null> {
  const { data: row, error } = await db
    .from("platform_team_invitations")
    .select("user_id, email")
    .eq("token_hash", hashToken(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  if (!row) return null;

  const [access, account] = await Promise.all([
    readLivePlatformAccess(db, row.user_id),
    db.auth.admin.getUserById(row.user_id),
  ]);
  if (account.error) throw account.error;
  const { user } = account.data;
  if (access.length === 0 || user.last_sign_in_at || user.email?.toLowerCase() !== row.email) {
    return null;
  }
  return { userId: row.user_id, email: row.email };
}

/** Sets the first password. The link works once, even when it is sent twice at the same time. */
export async function acceptTeamInvitation(
  db: SupabaseClient,
  token: string,
  password: string,
): Promise<TeamInvitation | null> {
  const invitation = await findTeamInvitation(db, token);
  if (!invitation) return null;

  const { data: used, error } = await db
    .from("platform_team_invitations")
    .delete()
    .eq("token_hash", hashToken(token))
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!used) return null;

  const updated = await db.auth.admin.updateUserById(invitation.userId, { password });
  if (updated.error) {
    // Nothing was set, so the link stays good. A newer one, sent meanwhile, wins.
    const restored = await db
      .from("platform_team_invitations")
      .upsert(used, { onConflict: "user_id", ignoreDuplicates: true });
    if (restored.error) logger.error({ err: restored.error }, "team invitation was not restored");
    throw updated.error;
  }
  return invitation;
}
