# Feature: Staff lists on the Home

**From build-plan:** feature 61c (item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61c-home-staff-lists`

## Goal

Under the shift card, staff see two lists side by side, as on the canvas:
**Open shifts for you** and **Your requests**, each with a dashed empty state.
They replace the Cover requests and Available shifts summary cards and the
"Open shifts & requests" rail. Staff with nothing scheduled still see both
lists beside the full-page empty state (owner, 2026-12-02).

## Design reference

- Canvas "Web Home harmonized with mobile"
  (https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy): **C · Side panel**,
  User screen, and **C · Admin on My schedule, User on next week** for the
  dashed empty states.
- Browser: the real Home as `qa-regular` (nothing scheduled locally) shows
  the empty state with both lists and their dashed empty boxes, light and dark.

## In scope

- **Layout:** the shift card full width in the main area, then a two-column
  grid (one column below 1024px): Open shifts for you, then Your requests.
- **Open shifts for you** (subtitle "You're qualified and free for these"):
  one row per open shift or posted pickup the person can take, from the
  existing `buildAvailableShiftItems` rules: "Thu, Dec 3 · Evening Shift",
  then the time and focus area, and a **Claim** button (the product's term on
  web and mobile; the canvas mock said Pick up). Claim keeps today's actions
  (`shiftRequests.claim`, `shiftRequests.volunteer`). Empty: a dashed box
  "No open shifts fit you these 2 weeks" (or "this period" when browsing a
  different period).
- **Your requests:**
  - first, what a teammate asked of you (a swap, or cover), with **Accept**
    and **Decline** as today;
  - then your own waiting requests with a status pill: "Waiting for Dana K.",
    "Waiting for a manager", "Waiting for someone to pick it up";
  - each row names the day and shift.
  - Empty: a dashed box "You have no open requests".
- **Nothing scheduled:** the full-page empty state keeps its place and the two
  lists follow under it.
- Remove `CoverRequestsSection`, `AvailableShiftsSection`,
  `ActionRailSection`, their cards and helpers left unused, and the loading
  skeleton's rail; the skeleton shows the two lists.

## Out of scope

- The manager screen (61d), narrow-width band (61e), Month (61f).
- New request kinds or flows; no API or migration.

## Build steps

- [x] **Step 1 - List model** - `home/homeStaffListsModel.ts`: from the available
      shift items and the viewer's requests, the rows of both lists with their
      labels, pills and empty wording. _Done when:_ tests cover open shifts,
      pickups, asks of you, each waiting text, ordering by date, and the empty
      wording per period.
- [x] **Step 2 - Render and replace** - `home/HomeStaffLists.tsx` under the
      shift card; the old sections and rail go; the empty Home keeps the
      lists. _Done when:_ type-check, lint and `UserDashboard.test.tsx` pass
      with Claim, Accept and Decline still calling the same actions; browser
      screenshots light and dark.
- [x] **Step 3 - Skeleton and docs** - the skeleton's two lists;
      `docs/features/dashboard.mdx`; fingerprints.
      _Done when:_ `docs:check` and `docs:verify` pass.

## Data / contracts

- `HomeListRow` is a union of `open` (with the shift as payload for Claim),
  `ask` (the request as payload for Accept and Decline) and `mine` (with a
  waiting pill), built in `home/homeStaffListsModel.ts`. No API or migration change.

## Testing

- Vitest for the list model and the Home's actions; browser screenshots.
