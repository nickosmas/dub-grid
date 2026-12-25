# Feature: Every sandbox example always works

**From build-plan:** feature 68n
**Status:** complete

## Goal

Every lesson in the test sandbox has what it needs, whoever opens it and
however little their organization has set up (owner, 2026-12-25).

## What it does

- **The person is at work.** The sandbox ignores their first day and Away
  status, as it already did for planned leave.
- **Practice teammates.** `planSampleSchedule` tries the sample with the
  organization's own staff first, then adds one to four people named "Practice
  Teammate" until every lesson has an example.
- **A basic setup.** `addMissingSetup` adds only what is missing to the copy: a
  department, an area, a day and an evening shift, a job, two absences. An area
  outside every scheduled department is put in one, or the schedule won't open.
- **Checked before it opens.** `lessonsWithoutExample` names any lesson still
  without an example. Learn DubGrid leaves it out of the sandbox, and starting
  it opens the list with a message instead of a lesson that stops halfway.
- **A sandbox counts as set up**, on the server and in the browser, so an
  organization that hasn't finished its own setup can still practice.

## Fixed along the way

- The web swap list offered shifts already in someone's waiting request, which
  the server then refused, on the real schedule too. It leaves them out now, as
  the phone does (`fetchWaitingRequestDays`, shared by both). It returns people's
  days only, never what the request is.
- Swap, pickup and Auto-build examples weren't certain in ordinary
  organizations either.
- Requirements in the copy that ask for nobody are dropped.
- A Super Admin whose setup became unfinished again lost the whole header, since
  it waits for billing and billing refused during setup. It answers now.
- Having seen a guide is remembered during setup, so it isn't offered again.

## Testing

Unit tests over thousands of random teams, database tests that run each staff
lesson's own call for a new hire alone, someone Away and an organization with
nothing set up. In a browser, all five staff lessons were walked as that new
hire, and all nine manager lessons as the Super Admin of an empty organization.
