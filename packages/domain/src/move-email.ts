import type { OrgRole } from "./org-roles";
import { isSelfAction } from "./self-guard";

/**
 * Whether the viewer is offered Move to a new email for this person, on web
 * and in the app. The server applies the same limits: an Admin can't choose
 * who holds another Admin's access, and a person changes their own email on
 * their profile.
 */
export function canOfferMoveToNewEmail({
  employee,
  orgRole,
  currentUserId,
  canGrantElevatedRoles,
}: {
  employee: { userId?: string | null; status?: string | null };
  orgRole: OrgRole | null | undefined;
  currentUserId: string | null | undefined;
  /** A Super Admin or Gridmaster. */
  canGrantElevatedRoles: boolean;
}): boolean {
  return (
    Boolean(employee.userId) &&
    employee.status !== "removed" &&
    !isSelfAction(currentUserId, employee.userId) &&
    (orgRole === "user" || orgRole == null || canGrantElevatedRoles)
  );
}

/** What a manager reads on opening a joined person's email, on web and in the app. */
export const LOCKED_EMAIL_TITLE = "People change their own email";
export const MOVE_EMAIL_STEPS_TITLE = "What happens next";

export function describeLockedEmail(firstName: string, canMove: boolean): string {
  const name = firstName.trim() || "this person";
  return canMove
    ? `If ${name} has lost access to this email, you can help move them to a new one.`
    : `Ask ${name} to change it on their profile.`;
}

/** Why an address both apps already know can't be where someone moves, or null. */
export function describeMoveEmailMistake(
  nextEmail: string,
  {
    firstName,
    currentEmail,
    viewerEmail,
  }: {
    firstName: string;
    currentEmail: string | null | undefined;
    viewerEmail: string | null | undefined;
  },
): string | null {
  const normalize = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();
  const next = normalize(nextEmail);
  if (!next) return null;
  const name = firstName.trim();
  if (next === normalize(currentEmail)) {
    return `That's already ${name ? `${name}'s` : "their"} email. Shortest move ever.`;
  }
  if (next === normalize(viewerEmail)) {
    return `That's your email. ${name || "They"} can't move in with you.`;
  }
  return null;
}

export interface MoveEmailStep {
  title: string;
  detail: string;
}

/** What a move does, in the order it happens. */
export function describeMoveEmailSteps(
  firstName: string,
  orgName: string | null | undefined,
): MoveEmailStep[] {
  return [
    {
      title: "The old email stops working",
      detail: `${firstName.trim() || "They"} can't open ${orgName?.trim() || "this organization"} with it.`,
    },
    {
      title: "An invite goes to the new email",
      detail: "They accept it and set a new password.",
    },
    {
      title: "Everything else stays the same",
      detail: "They keep their shifts, history and access role.",
    },
  ];
}

/** Undoing a move for someone who can open their old mailbox again, before they join with the new one. */
export const MOVE_BACK_LABEL = "Move back to old email";

export function describeMoveBack(oldEmail: string, hasOpenInvite: boolean) {
  return {
    title: `Move back to ${oldEmail}?`,
    message: "Only do this if they can open that email again.",
    points: [
      "They can sign in with it again, at the same access role.",
      ...(hasOpenInvite ? ["The invite to the new email stops working."] : []),
    ],
    confirmLabel: "Move back",
  };
}
