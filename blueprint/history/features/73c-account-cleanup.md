# 73c. Account cleanup

Shipped 2026-12-28. Migration 197.

- `list_unused_accounts` finds accounts nobody can use: never joined (due 30 days
  after they were made, unless an invitation is open), left their last
  organization or the DubGrid team (90 days), and terminated (no date). It never
  lists anyone in an organization or on the team.
- Gridmaster > People shows when each is due under Other accounts. An Owner or
  Administrator selects up to 20 and deletes them with a reason and fresh proof
  (`people.delete`). The server checks each one is still unused. The person gets
  the usual "account deleted" email.
- `keep_deleted_account` saves the record in `deleted_accounts` first; if it can't,
  nothing is deleted. Only the server reads the table.
- Organizations keep past staff, and the names on published schedules, requests
  and the activity log, for people who were in that organization.
- People > Deleted opens the person's page, read only, with their history. Someone
  who comes back has a link to the earlier account.
- The email can be invited again, except a terminated account's.
- Gridmaster keeps the name and email until the person asks for their data to be
  deleted. Erasing or deleting their own account blanks earlier records under the
  same email (`forgetEmail`); a terminated one keeps only the email.
- Links that made it impossible to delete anyone who had published, saved a draft
  or viewed as someone were removed; the history they pointed from stays.

Not built on purpose: the automatic run. A switch that was never set reads as on
here, so the job ships only after the owner has checked the list.
