# Request details say what happened, and who decides next

**Type:** Fix
**Status:** verified

## The problem

An opened request, in web History, on the web Requests list and on the
phone's request page, shows its shifts as gray panels and then a stack of
loose lines: a clock with "Decided ..." or "Requested ..." (a UTC date, so a
request made late in the evening reads as the next day), the absence as a
colored pill, and the manager's note run into a "Manager note:" line. Nothing
says what the request did, who decided it, or what answering it will do for
this reader. The History ledger also cuts long titles and summaries off with
an ellipsis, and a picked-up open shift is labeled "Your shift".

## The fix

Option A of the "Request history: expanded rows" canvas (owner, 2026-12-08):

- A banner leads every opened request, with the request's own glyph in a
  colored disc and two lines:
  - decided: what it did (green gained, amber swapped, gray given away, red
    called off) and who approved it, or "Nothing changed" and why (gray);
  - waiting: on whom (slate for a teammate, amber for a manager) and what
    this reader's answer does. An approver is never told a manager decides
    next.
- Approvers' names come from the server and follow Settings > Display's
  publisher setting; hidden or unknown reads "A manager approved it."
- Each shift is a date-card block: the WED / 18 tile, whose shift (a
  picked-up open shift is "Open shift"), the shift, time and hours, area.
  A swap stacks its two shifts with the arrows glyph pointing down the stack.
- An absence is its own line under the shift, never a pill: "**Sick
  absence** in place of this shift", plus ", with Marcus covering" on a cover
  request.
- A manager's note is its own box, "Note from Dana Ortiz" (or "Manager
  note" when the name is hidden).
- The note field and buttons follow; the meta line reads "Asked Dec 7 at
  8:10 AM" in the reader's time zone.
- Nothing truncates: ledger titles and summaries wrap.

Must not break: the approve, reject, cancel, claim and respond flows and
their confirmations, the active list's row actions, focus scrolling.

## Build steps

- [x] Shared banner copy in `@dubgrid/domain` with tests; "Open shift" label
      for a picked-up open shift. Done when the banner tests cover every
      waiting and decided case for staff and approvers.
- [x] Approver names on web History and phone History responses, gated by
      the publisher setting. Done when route tests show a name, and none when
      hidden.
- [x] Web details in option A, ledger text wraps, local "Asked" date. Done
      when History and Requests show the banner, date cards, absence line and
      note box in the browser.
- [x] Phone detail in option A. Done when the request page shows the banner,
      absence line and note box in the simulator.

## Verify

Open History on web as an approver and as staff: each decided request leads
with its banner; a long summary wraps. Open a waiting request in Needs you
and in Yours. On the phone, open a request page.

## Outcome

- Web History and Requests open to the banner, date-card shifts, absence
  line, note box and "Asked" line; checked in the browser in light and dark
  on Calm Haven History (expired swap, rejected and approved open-shift
  pickups, "Approved by QA SuperAdmin.").
- The phone detail is covered by the screen and component tests only; it was
  not run in a simulator.
- History row summaries keep the shift date: their date column is the
  decision date, not the shift's.
- Shift blocks show no hours, matching the phone's tickets.
- On the phone's request page the details sit straight on the page, each
  shift its own white panel; a swap keeps its seam disc, colored by the
  request's status as its banner is (owner, 2026-12-08).
