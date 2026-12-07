# Fix: Requests is one page, most urgent first

**Type:** Fix
**Status:** complete

## Problem

The phone's Requests tab split requests into Available, All, Mine, Approval
and History tabs. Which tab held what had to be guessed, open shifts sat
beside requests that weren't anyone's to take, and the asker of a request
and the person asked found it under different tabs. The owner asked for a
rethink from first principles (2026-12-06).

## Fix

Owner-approved design (2026-12-06): the "Requests as one page" canvas.

People come to Requests to answer what waits on them, pick up extra work,
follow what they asked, oversee the team (managers) and look back. Requests
is now one page of sections in that order, each shown only when it has
something:

- **Needs you**: a teammate's swap or cover to answer, and, for an approver,
  requests waiting on them, with their answer buttons.
- **Your requests**: what you asked, with who each waits on.
- **Open shifts**: shifts you can take, three before **See all**, which
  opens every open shift by day. Never your own, never one asked of one
  person, and never repeated under Team requests.
- **Team requests** (people who see every request): what waits on someone
  else, as rows that open each request's page; three before **See all**.
- **Past requests**: a row that opens the history page.

With nothing to show, "Nothing needs you" fills the page, points to the
person's shifts in Schedule (or Home), where a request starts, and offers
See past requests as a link with an arrow, the empty state's style for
pointing elsewhere (owner, 2026-12-06); the Past requests row
closes the page only when something is on it. Section counts sit beside the
title and See all at the header's end. Each See all and Past requests is a
page of its own (`/requests/open-shifts`, `/requests/team`,
`/requests/history`) with a native large title and Back. Old links that
name a tab land on what replaced it; the Home open-shifts card goes to Open
shifts, and Home's approval rows and the shift page's View in Requests open
the request's page. The iPhone Duo keeps the split view, listing the page's
items in the same order.

## Verify

- Mobile type-check and eslint; the whole mobile suite (236 files, 1,976
  tests), with new tests for the page's order, See all, the Open shifts page,
  Team requests rows and a manager withdrawing a swap from its page.
- Simulator (local stack, test requests added and deleted after): Needs you
  with a swap to answer, Your requests, Open shifts with See all opening the
  by-day page, Past requests opening its page.
- Not seen on a simulator: a manager's view (Team requests), since the
  signed-in simulator account is staff; covered by the tests.
