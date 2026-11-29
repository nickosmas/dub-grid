# Feature: Approvals recorded as changes

**From build-plan:** feature 57b (item 57, Request marks on the schedule)
**Status:** verified
**Branch:** feature/57b-approvals-recorded-as-changes

## Goal

Approving a shift request records the cells it wrote as a change linked to
that request, the way a publish records its cells, so "since you last looked"
and Highlight changes include approvals. One migration. Web only (item 57).

## Decisions

- Approvals get their own record, `shift_request_changes`, not a
  `publish_history` row. `publish_history` keeps the last 100 rows per
  organization and decides which weeks staff can see (`published-ranges`), so
  approval rows there would prune real publishes sooner and could hide old
  weeks from staff. Publish History stays a list of publishes.
- The rows have `schedule_publish_changes`' columns, so the route maps them
  through the same `toPublishChanges`, hidden-staff, absence-name and
  change-detail masking as a publish.
- The cells are `shift_request_published_cells(request)`, the ones approval
  already discards drafts for. Each is read before and after the approval;
  only a cell whose published state changed is recorded (`new`, `modified`,
  `deleted`), credited to the approver.
- `GET /api/schedule/publish-history/recent` returns each approval as an entry
  beside the publishes, newest first, with `requestId` set (`null` on a
  publish) and `publishedBy` the approver, masked the same way. An approval's
  `new` change is always an addition: a request only touches published days.
- Rows go with their request (cascade) and their organization.

## Out of scope (57c)

Outcome chips and colors, "who approved it and when" in the hover card and
panel, "Was" lines, and the banner counting approvals apart from publishes.
Until 57c the banner's "across N publishes" counts an approval as one.

## Steps

1. [x] Migration 145: `shift_request_changes` (org-bound keys, the org_id
       guard, RLS like `schedule_publish_changes`), and
       `resolve_shift_request_checked` records the changed cells on approval.
       Integration test: a call-off approval records the requester's cell as
       modified, a swap records both people's days, a decline records nothing.
2. [x] The recent route merges approval entries (`requestId`), with route
       tests for ordering, masking and the date-range form; `PublishHistoryEntry`
       gains `requestId`.

## Done when

- Approving a request writes one change row per cell it changed, linked to
  the request, and nothing for a decline.
- After an approval, the recent route's `since` and date-range forms return
  it as an entry with its changes, hidden staff and change details masked as
  for a publish.
- Type-check, lint and the web tests pass; CI's integration suites pass with
  the migration applied.
