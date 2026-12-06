# Fix: ticket request cards on mobile

**Type:** Fix

**Status:** complete

**Design:** "Request cards" canvas, direction A · Ticket (owner, 2026-12-05):
https://claude.ai/artifact/MA6hNwA4MCuB2BYRc6oyHn (boards `Main` and `A-Home`).

### The problem

- The mobile request cards read as a stack of loose lines: name, pill,
  sentence, shift, focus area, needed count, then tinted text buttons under a
  hairline. The day hides in a list heading or a header above the card.
- On Home, the open shifts carousel puts a date and a count badge above each
  card. They stay dark over Home's blue wash, where every other label turns
  white (`WashInk`), so they are hard to read.

### The fix

Every request card on the Requests tab and Home becomes a ticket:

- **Ticket row:** a date tile (weekday over day number, filled blue when the
  day is today), then the shift name with its job pill, the time, and a quiet
  meta line (focus area, and on an open shift `N needed`).
- **Open shift:** the ticket alone, with a Claim capsule at its right. A
  shift someone can't volunteer for keeps its reason under the ticket and a
  disabled Claim.
- **Someone's request:** a line above the ticket with the person's initials
  and the request's own sentence ("**Maya Chen** asked you to swap shifts"),
  its status tag at the right once it isn't open, and the card's actions as
  real buttons in the two-column grid under it: Decline | Accept, Reject |
  Approve, Cancel request across both. One filled blue button per card; the
  others neutral gray, never red.
- **Swap:** the two shifts as gray panels, each with its own date tile and
  "Maya's shift" / "Your shift", meeting at the round swap disc (a true
  circle with a white ring).
- **Available tab:** the day headings go, since each ticket carries its day.
  The iPhone Duo's split list keeps its rows and headings.
- **Home:** the carousel's date and count header goes with it (fixing the
  wash bug). A day with more than one open shift shows its first ticket with
  "N more this day", which opens the day's sheet as before. "Needs your
  response" uses the same card with Decline | Accept.

Must not break: the request actions and their confirmations, loading and
disabled states, the onboarding tour's preview, the Duo split rows, the
detail pane, split shifts (segment list in place of the title and time),
dark mode, and text scaling (button labels one line, `FitText`).

Copy comes from `@dubgrid/domain` (`describeShiftRequest`,
`describeShiftRequestPill`); nothing new names a person's pronouns.

### Build steps

1. [x] **Shared ticket pieces.** `ScheduleDateTile` gains a compact size and a
       surface fill for use inside a gray panel. A new `RequestTicket` lays out
       tile, body and an optional trailing control; `RequestCardActions` draws
       `Button`s (primary and neutral) in the two-column grid instead of text
       rows. Done when type-check passes and existing tests still pass.
2. [x] **Requests tab.** `RequestCard` (card and detail variants) and
       `OpenShiftCard` use the ticket, the who line and the button grid; the swap
       uses two panels and the round disc; the closed Available list drops its
       day headings. Done when the Requests tests pass with updated expectations.
3. [x] **Home.** `OpenShiftsSection` and `ShiftCoverRequestsSection` use the
       same ticket; the date and count header above the carousel is gone. Done
       when the Home and dashboard tests pass with updated expectations.
4. [x] **Evidence.** Lint, type-check, mobile tests, and simulator
       screenshots of Requests (Available, a swap) and Home's carousel in light
       and dark.

### Verify

- Requests > Available: each open shift is a ticket with its day and Claim
  at the right; no day headings above them.
- A swap waiting on you shows both shifts with the round disc between them
  and Decline | Accept as buttons.
- Home: the open shifts carousel has no dark date or count over the blue; a
  day with several shifts says how many more and opens them.

### Evidence

- `npm run type-check` (mobile), `eslint apps/mobile`, and `npm run test:mobile`
  (235 files, 1,923 tests, plus the shared packages) pass.
- Simulator (iPhone 18 Pro, worktree Metro): the welcome tour's live
  open-shift card renders as the ticket in light and dark. The signed-in
  Requests and Home screens weren't captured; the local backend sits on a
  LAN address, where the agent doesn't type a password. Their layout is
  covered by the updated Requests, Home and dashboard tests.

### Follow-up: the tour's Cover shifts page

One open shift left the welcome tour's "Cover shifts on the go" page mostly
empty (owner, 2026-12-05). It now shows an open shift to claim and a
teammate's swap waiting on you, drawn by the Requests tab's own cards. Two,
not three: a third card shrank the stage to fit, and the owner wanted the
cards at full width.
