import { lookupInvitation } from "../../../shared/lib/api";
import { getMobileEnvConfig } from "../../../shared/lib/env";
import { saveLastOrg } from "../../../shared/lib/session";
import { rememberInvitedFirstName } from "../../onboarding/lib/invited-first-name";

/**
 * Remembers what a live invite says before the person has an account: its
 * organization, through the same remembered-organization path sign-in reads,
 * and their first name for the tour. A dead token or no connection saves
 * nothing; the invite page explains a dead link itself.
 */
export async function rememberInvite(token: string): Promise<void> {
  try {
    const invite = await lookupInvitation(token);
    if (invite.orgSlug) {
      await saveLastOrg({ slug: invite.orgSlug, name: invite.orgName, signedIn: false });
    }
    await rememberInvitedFirstName(invite.firstName);
  } catch {
    // Nothing to remember.
  }
}

/** The web page that accepts the invite; only the web can create the account. */
export function inviteAcceptUrl(token: string, email: string | null): string {
  const origin = getMobileEnvConfig().apiBaseUrl.replace(/\/+$/, "");
  const params = [`token=${encodeURIComponent(token)}`];
  if (email) params.push(`email=${encodeURIComponent(email)}`);
  return `${origin}/accept-invite?${params.join("&")}`;
}
