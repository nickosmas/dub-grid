// The opaque dead-token contract, kept free of server imports so the accept
// page can recognise it without bundling next/server.
// One message for every reason a link is dead, so it never says which. It
// names replacement because a reissue is the likeliest reason a link the
// person still holds has stopped working.
export const DEAD_INVITATION_MESSAGE =
  "Use the link in your newest invitation email. If you already accepted, sign in. Otherwise, ask for a new invitation.";
export const DEAD_INVITATION_CODE = "INVITATION_INVALID";
