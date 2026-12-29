# 73d. Data requests

Shipped 2026-12-28. Migration 198.

- `data_requests` holds each request for a copy of someone's data or its
  deletion, due 30 days after they asked. One of each kind can be open. Only the
  server reads it, and nothing deletes a row.
- A person's Gridmaster page lists their requests, deleted accounts included.
  Owners and Administrators (`people.data.manage`) record one, act on it, or turn
  it down with a reason. Compliance lists every open one, and Home names the one
  due first, urgent from 7 days before.
- **Copy**: `buildDataCopy` makes the same file for Gridmaster and
  `GET /api/auth/data-export`. It reads every row, adds shift requests, alerts,
  sessions and emails sent, and fails rather than leave something out. The
  download is logged before the file is sent. DubGrid emails it by hand, then
  marks it sent.
- **Deletion**: refused for the team, for someone still in an organization, and
  while their copy is still to be sent. It saves who they were, deletes the
  account and what only it used, and clears their email, phone and contact notes
  from past staff records and any earlier deleted account
  (`erase_deleted_account`). Each step can run again, so one that fails stays
  open. A terminated person's email is kept, because it is what blocks them.
- **History is never altered** (owner, 2026-12-28). `gdpr_erase_user_data` used to
  rename people "Deleted User" and blank the activity log and role history; now
  their name and every log entry stay. Someone who deletes their own account
  keeps their name on history too. The Terms and Privacy Policy say so.
- `purge_expired_data`, which nothing ran, would have deleted past staff,
  schedules and logs by age. It is gone, with the "Data retention" setting that
  only it used.
