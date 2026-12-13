/**
 * The first name of the person an invite was sent to, when the app was opened
 * from that invite's link. Before sign-in the app knows nothing else about
 * who is holding the phone, so the tour greets by name only through this.
 * Null until the app opens invite links (sign-in piece 3 fills it in).
 */
export function getInvitedFirstName(): string | null {
  return null;
}
