import { STEP_UP_REQUIRED_CODE } from "@dubgrid/authz";
import { DEAD_INVITATION_CODE, DEAD_INVITATION_MESSAGE } from "@/lib/auth/dead-invitation";

export type AcceptFailure = "step-up" | "already-accepted" | "dead" | "unavailable";

/**
 * Sort a failed acceptance. Only the opaque dead-token response may be shown
 * as an invalid invitation: a second-factor challenge or an outage used to
 * reach the invitee as "no longer valid", sending them to ask for a new link
 * that would have failed the same way (finding F-12).
 */
export function classifyAcceptFailure(error: unknown): AcceptFailure {
  const fields = (error ?? {}) as { status?: unknown; code?: unknown };
  const message = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();

  if (fields.status === 403 && fields.code === STEP_UP_REQUIRED_CODE) return "step-up";
  if (
    (fields.code === "P0001" && message.includes("already")) ||
    message.includes("already been accepted")
  ) {
    return "already-accepted";
  }
  if (fields.code === DEAD_INVITATION_CODE) return "dead";
  return "unavailable";
}

export function describeAcceptFailure(failure: "step-up" | "unavailable"): string {
  if (failure === "step-up") {
    return "That code didn't work. Check your authenticator app and try again.";
  }
  return "Couldn't accept your invitation. Try again.";
}

/**
 * The dead-link card's message. It differs only when this attempt has just
 * created the invitee's account, so they know it exists before being sent to
 * find a newer link.
 */
export function describeDeadInvitation(accountCreated: boolean): string {
  return accountCreated
    ? "Your account was created, but you haven't joined yet. Use the link in your newest invitation email, or ask for a new one."
    : DEAD_INVITATION_MESSAGE;
}
