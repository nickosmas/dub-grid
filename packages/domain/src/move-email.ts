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
export const LOCKED_EMAIL_TITLE = "Only users can change their own email";
export const MOVE_EMAIL_STEPS_TITLE = "What happens when you move them";

export function describeLockedEmail(firstName: string, canMove: boolean): string {
  const name = firstName.trim() || "this person";
  return canMove
    ? `If ${name} has lost access to this email, you can help move them to a new one.`
    : `Ask ${name} to change it on their profile.`;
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
