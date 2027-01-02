import type { DirectoryPerson, Employee } from "@/types";

/** Where a person's app account stands, as the People table's Access role column says it. */
export type StaffAccountState = "linked" | "invited" | "not_invited" | "no_email";

export const STAFF_ACCOUNT_STATES: readonly StaffAccountState[] = [
  "linked",
  "invited",
  "not_invited",
  "no_email",
];

export const STAFF_ACCOUNT_STATE_LABELS: Readonly<Record<StaffAccountState, string>> = {
  linked: "Joined",
  invited: "Invited",
  not_invited: "Not invited",
  no_email: "No email",
};

/** The Account filter's choices, the same on both tabs. */
export const ACCOUNT_ITEMS = STAFF_ACCOUNT_STATES.map((state) => ({
  value: state,
  label: STAFF_ACCOUNT_STATE_LABELS[state],
}));

/**
 * The column and the Account filter both read this, so a filter can never
 * return someone whose row says something else.
 */
export function getStaffAccountState(
  employee: Pick<Employee, "userId" | "email">,
  hasPendingInvite: boolean,
): StaffAccountState {
  if (employee.userId) return "linked";
  if (hasPendingInvite) return "invited";
  return employee.email ? "not_invited" : "no_email";
}

/** The same four states for a directory row. An expired invitation no longer counts as one. */
export function getDirectoryAccountState(
  person: Pick<DirectoryPerson, "hasAppAccess" | "invitationStatus" | "email">,
): StaffAccountState {
  if (person.hasAppAccess) return "linked";
  if (person.invitationStatus === "pending") return "invited";
  return person.email ? "not_invited" : "no_email";
}
