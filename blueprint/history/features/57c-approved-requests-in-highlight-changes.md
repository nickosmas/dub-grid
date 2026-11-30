# Feature: Approved requests in Highlight changes

**From build-plan:** feature 57c (item 57, Request marks on the schedule)
**Status:** verified
**Branch:** feature/57c-approved-requests-in-highlight-changes

## Goal

With Highlight changes on, the web grid labels each day an approved request
changed with what happened, colors it by what happened to the day, and says
who approved it and when. The banner counts approved requests apart from
publishes. Web only (item 57). Design reference: the "Request marks on the
schedule" canvas, Approved stages, Hover cards and Panel after an approved
swap.

## Decisions

- The recent route (57b) carries each approval change's request
  (`approvedRequest`: type, requester, target, whether it is a claim on a
  call-off's open shift). `approvedRequestOutcome` turns it into the chip:
  Picked up, Given away, Swapped or Called off. The color is the change kind:
  green gained a shift (`new`), amber changed (`modified`), red lost its
  shift (`deleted`). In a pickup where both days only changed, the
  requester of an offer gives and anyone else receives.
- Titles: "Swapped with {name}", "Called off", "Picked up from {name}",
  "Picked up an open shift" (a volunteer, or a call-off's open shift),
  "Picked up by {name}".
- The page attaches the outcome to each highlighted change
  (`HighlightedPublishChange.approvalOutcome`). A request approved on a
  period first published in the same window would fold into that baseline
  and show nothing, so then the approval shows on its own.
- Grid: the chip names the outcome (`GridDiffBadgeConfig.label`), the ring
  takes its color, and the hover card and tooltip lead with the title and
  "Approved {when} by {name}." A day the approval emptied keeps the removed
  ghost with the Given away or Swapped chip.
- The open shift a call-off leaves carries its call-off (`parentRequestId`);
  while Highlight changes shows that call-off's approval, it has a New chip
  across its top edge and a green ring, and its hint says whose call-off
  left it open and who approved it.
- Panel: the published-change card's title is the outcome and its detail
  "Approved ... by ...", with the Was block below; the first shift carries
  the outcome chip unless a draft's chip outranks it.
- Banner: "Published {when}" and its counts cover publishes, then "and N
  requests approved"; with approvals only, "N requests approved since you
  last looked". Who approved follows the same Show publisher setting as
  who published.

## Evidence

- `approved-request-outcome.test.ts` (7), the approval wording in
  `gridHelpers.test.ts`, the route's `approvedRequest` test, and the
  updated open-shift mapping test.
- Browser, local database with 144 and 145, Calm Haven as the QA Super
  Admin: a published week, then an approved call-off and an approved
  pickup. The grid showed Called off (amber) on the Sick day, Given away
  (red) on the emptied day, Picked up (green) on the claimer's day, New on
  the call-off's open shift, and the banner "Published 3 min ago · 1 new ·
  1 changed · 1 removed · and 2 requests approved". The hover card and the
  panel read "Called off / Approved Nov 28, 2026, 7:03 PM PST by QA
  SuperAdmin." with the Was block.
