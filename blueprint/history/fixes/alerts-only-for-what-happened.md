# Alerts, emails, messages and the activity log say only what happened

**Type:** Fix

After cancelling two-factor setup sent a false "method was removed" email, a
search of the whole app for the same kind of bug (owner, 2026-12-27) found these.

**Alerts and emails**

- Adding or removing a schedule note alerted staff before the change was
  published. That alert is gone; none is sent when notes publish.
- A two-factor reset always said an authenticator app was removed, even when the
  person had none.
- A failed payment could be announced after the invoice was paid.
- A change to contact notes, which staff can't see, alerted them.
- The daily status job suspended, offboarded and emailed people in archived
  organizations.

**Activity log**

- Asking for a password reset read "Reset their password".
- A subscription set to end later read as canceled.
- Coverage requirements showed the rows saved as the number of people.
- Deleting a certification, role or department read as no changes.
- Recurring and repeating shift changes hid what was removed and how far they
  reached; a partly failed recurring save wasn't logged.
- Stripe housekeeping read as a billing details change, and a removed payment
  method as an updated one.
- A discard counted drafts it kept, and a note put back read as added.
- A wrong password in the app read as not allowed.

**Messages**

- The app called a password wrong while sign-in was down, and said changes were
  saved when only a name change was requested.
- Confirming a password or code said to check it when the server was slow or the
  connection dropped.
- Archiving or deleting an organization hid a failed subscription cancellation.
- Ending an impersonation, and Auto-build, reported success after a failure.
