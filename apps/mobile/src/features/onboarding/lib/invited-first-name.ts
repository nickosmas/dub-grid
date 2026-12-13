import {
  clearInvitedFirstName,
  loadInvitedFirstName,
  saveInvitedFirstName,
} from "../../../shared/lib/session";

let invitedFirstName: string | null = null;

/**
 * The first name of the person an invite was sent to, when the app was opened
 * from that invite's link. Before sign-in the app knows nothing else about
 * who is holding the phone, so the tour greets by name only through this.
 * Synchronous for render: an invite link sets it, and `primeInvitedFirstName`
 * reads what an earlier launch stored.
 */
export function getInvitedFirstName(): string | null {
  return invitedFirstName;
}

export async function rememberInvitedFirstName(
  firstName: string | null | undefined,
): Promise<void> {
  invitedFirstName = firstName?.trim() || null;
  await saveInvitedFirstName(invitedFirstName);
}

/** Reads the stored name at startup, unless an invite link already set one. */
export async function primeInvitedFirstName(): Promise<void> {
  const stored = await loadInvitedFirstName();
  invitedFirstName ??= stored;
}

/** Once someone signs in the app knows them, so the device stops keeping it. */
export async function forgetInvitedFirstName(): Promise<void> {
  invitedFirstName = null;
  await clearInvitedFirstName();
}
