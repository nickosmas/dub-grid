# Fix: Move back to an old email

**Type:** Fix

Owner, 2026-12-27: what happens when someone who was moved to a new email gets
back into the old mailbox before accepting the invite?

## The problem

Move to a new email ends the old account's access at once. Nothing could undo
it: the database counts the ended membership as a member, so inviting the old
address was refused with "That user is already a member of this organization",
which wasn't true.

## The fix

- **Move back to old email**, on the person's page (web) and screen (app), until
  they join with the new address. The record returns to the account it left, its
  membership reopens at the role it had, and the invite to the new address
  stops working.
- A manager decides, with fresh proof, since regaining a mailbox doesn't prove
  who is using it. Only a Super Admin can move an Admin or Super Admin.
- The old address gets an email saying it opens the organization again, unless
  the person is suspended. The activity log records it.
- Inviting an address whose access here ended, or moving someone to one, says so
  and points at Move back, instead of calling them a member or moving them to an
  address that can't be invited.
- The move now records the account it left, so a move back finds it even if the
  person changes their sign-in email. Earlier moves are found by address.
