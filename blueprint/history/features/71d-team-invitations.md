# 71d. Invitations to the DubGrid team

**Type:** Feature
**Completed:** 2026-12-27

A new teammate used to get a password reset link, which works for 15 minutes,
so an email read an hour later was already dead.

- Adding someone to the team emails a one-time link to `/auth/join` that works
  for 72 hours, as an organization's invitations do.
- Team shows who is still invited and until when, and an Owner or Administrator
  can send a new invitation to anyone below them. The new one replaces the old.
- The link sets a first password only: it stops working once the person has
  signed in, their email changes, they leave the team or are deactivated.
- Migration 193 keeps a hash of the link in `platform_team_invitations`, which
  only the server reads. Sending again and joining are in the activity log.
