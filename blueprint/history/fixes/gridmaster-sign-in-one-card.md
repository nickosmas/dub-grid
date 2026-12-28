# Gridmaster signs in on one card

**Type:** Fix

The split sign-in page from 71c gave half the screen to a large mark on blue.
The owner disliked it and chose the first of four prototypes, the quiet page
(owner, 2026-12-27).

- **One card on the console's own background**, with the mark and "Gridmaster"
  above it and the policies at the foot. Two-factor, a lost authenticator, a
  forgotten or new password, the terms and signing out use the same page.
- **Forgot password** sits beside the Password label. Tab still goes from the
  email to the password.
- **A failed sign-in** is told on the form, above the button, and clears on the
  next try. It was a toast.
- **The policies are three links.** The team accepts the terms on their own
  page, so signing in no longer says "By continuing, I agree".
- **The code field** has a visible label.
- "Go to dubgrid.com" is gone.

An organization's own sign-in is unchanged. No endpoint, permission or
migration changed.
