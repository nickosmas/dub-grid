# Fix: the request page names its shift and says "you"; Claim spans the card

**Type:** Fix
**Status:** complete

## Problem

The owner's phone (2026-12-06), on a pickup they asked a teammate to cover:

- The blue box read "Diane works Nico's Unknown shift · Unknown job and Nico
  is Off." A shift's default job arrives at the phone unnamed, and the page's
  name lookup treated that as no shift at all.
- The box named the reader instead of saying "you".
- The page's title was "You": the title was whoever asked.
- "Working Today, Dec 6" listed the Evening Shift at 3:30 PM while the card
  above said 2:30 PM. The list took one time from its first person, so
  anyone working other hours read wrong. Each row ran shift, area and time
  together in bold over two lines.
- Open shifts carried a small Claim beside the ticket, while every other
  request answer is a full-width button under it.

## Fix

- `buildRequestResolvers`: an unnamed default job reads as the shift alone,
  as the web's resolvers name it.
- `describeRequestText` takes the reader's side (`viewer`) and says "you",
  "your" and "you're" for them; `describeRequestForViewer` passes it. The
  web's grid text passes none and is unchanged.
- The page's title is the kind of request ("Pickup request"), with who asked
  whom as one sentence under it ("You asked Diane Patterson to cover your
  shift"); a settled request's status sits above.
- "Working today, Dec 6": each shift is its name (and area) with its hours
  on the line under it, the hours most people work; anyone working others
  shows theirs beside their name.
- Claim is a full-width button under the ticket on the Requests tab and on
  Home's open shifts, like Cancel request, Decline and Accept.
- Owner (2026-12-06): the Working list includes everyone the request
  involves, for every kind of request, highlighted so they stand out. They
  come first on their shift, named in bold ("You" for the reader) with a
  tag for their part (owner, 2026-12-06: bold, no tinted row): Swapping, Calling off, Needs cover and
  Covering, Giving away and Claiming, Called off and Claiming, Offering,
  Volunteering. Someone the schedule doesn't list there (a teammate who
  would cover, a volunteer, or the asker missing from the team schedule) is
  added, and so is the shift when nobody else works it. This also puts the
  owner back on their own request's list.

## Build steps

1. [x] Name an unnamed default job by its shift, with a test.
2. [x] Request text says "you" to the reader, with tests.
3. [x] Request page title and the Working list.
4. [x] Claim under the ticket, full width.
5. [x] The request's people highlighted and tagged in the Working list.
6. [x] Mine shows "Waiting for Diane to respond" on a request its teammate
       hasn't answered; only managers saw it before.
7. [x] The approval queue's group for requests a teammate must answer is
       "Waiting on a teammate", not "Swaps awaiting a response": it holds
       pickups asked of someone too. Web and mobile share the label.
8. [x] Request and open-shift cards, on the Requests tab and Home, and the
       Working list name both days of a shift that ends at or past midnight
       ("Sun 2:30 PM - Mon 12:00 AM"), as the product rule and web Home do.
       `formatScheduleTimeRange` takes the shift's day for it; without one
       it reads as before, so other surfaces are unchanged.
9. [x] Each Requests tab is its own scroll view. Kept as one, a shorter tab
       inherited the last one's offset and opened tucked under the collapsed
       title: iOS doesn't pull it back, and React Native clamps `scrollTo`
       to the scroll view's own inset, so it can't reach the top above a
       native large title. Seen on the simulator: scrolled to the end of
       Mine, Available opens at its top, and the large title still follows
       the new scroll view.
10. [x] Owner (2026-12-06): Home and Schedule name both days too: Home's
        shift card and week list (also the Schedule tab's own view), the
        Schedule tab's team groups and custom times, the shift detail's
        time and its two-shift list, and the iPhone Duo day overview. The
        shift detail keeps a plain time for comparing teammates' hours under
        Working with. Seen on the simulator at normal text size: the shift
        detail reads "Mon 3:30 PM - Tue 12:00 AM" beside its countdown, and
        Home's week list the same. The month grid stays as it is.
11. [x] Owner (2026-12-06): every banner carries its icon. The request page's
        "what would happen" box is the app's info `StatusBanner`, titled
        "What happens next", instead of a hand-built blue box.

## Verify

- Mobile type-check, eslint and prettier on the changed files; the
  shift-requests, onboarding and schedule tests (145) and the schedule-core
  request text tests pass.
- Simulator (worktree Metro): the onboarding "Cover shifts" page shows Claim
  full width under the open shift. With an offer made through the app on
  the local stack, the request page reads "Pickup request", the card and
  the list say "Mon 3:30 PM - Tue 12:00 AM", and the list opens on "You"
  tagged Offering; tab switching as in step 9. The local
  test requests were deleted afterwards.
- Not found: why the team schedule left the reader's own shift out on the
  owner's phone. No server filter drops the reader. The list now adds the
  request's people itself, so the page reads right either way.
