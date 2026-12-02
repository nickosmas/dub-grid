# Feature: Managers on one screen

**From build-plan:** feature 61d (item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61d-home-managers`

## Goal

Super Admins and Admins get the same Home as staff, with their team beside it
on one screen (owner, 2026-12-01): the floating card shows Your hours beside
Team coverage and their own two weeks; the main area shows their shift card,
then their team's sections. The sticky period toolbar, the greeting banner and
the health summary card leave the manager Home; their facts move into the
card and Needs you.

## Design reference

- Canvas "Web Home harmonized with mobile"
  (https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy): **C · Side panel**,
  Admin screen ("My schedule and Team on one screen (no switch)") and
  `CScreen` with view "both".

## In scope

- **Card (managers):** Your hours beside Team coverage (the period's coverage
  percent, the "%" faint, and "N open gaps" under it, from
  `formatHomeCoverageCaption`), then the manager's own rows. With no coverage
  requirements set, the right figure reads "Not set up" with a link to set
  them up when the manager can. Managers see 2 weeks like staff (a Month
  switch for everyone comes in 61f).
- **Main area, top to bottom:**
  - the shift card for the picked day (61b), when the manager works shifts;
  - **Needs you**: the existing action queue (`ActionQueueCard`), unchanged;
  - **Coverage by focus area** beside **Open gaps** (`CoverageBySectionCard`,
    `OpenShiftsCard`), as today;
  - **Recent activity** beside **Overtime watch**, as today;
  - the setup checklist above everything while setup isn't finished.
- **A manager with nothing scheduled** (or management only): no card, the
  team sections fill the page (owner, 2026-12-01), under a slim period bar
  (arrows, Current period, "These 2 weeks · Nov 29 - Dec 12") so the period
  can still change. Super Admins gain the Needs you queue Admins have, which
  carries the drafts and approvals the removed summary counted.
- Expanded panels keep opening from each section.
- Removed: `DashboardHeader`, `DashboardGreeting`, `DashboardHero`,
  `MyScheduleRow`, `buildDashboardHeroMetrics` and their tests, and the
  skeleton's admin variant; guard tests and the docs manifest updated.

## Out of scope

- Narrow widths (61e): below 1024px the card stacks above the page as 61a.
- Month (61f). Mobile.

## Build steps

- [x] **Step 1 - Card team figure** - `HomeSideCard` takes an optional team
      figure (percent, caption, not-set-up link) shown beside Your hours, as on
      the canvas; a small pure helper formats it. _Done when:_ tests cover
      the figure with and without requirements; screenshots light and dark.
- [x] **Step 2 - One Home for every role** - `DashboardView` renders the
      Home layout for managers too: `UserDashboard` takes a `team` slot (the
      manager sections) and a `teamFigure`; the old header, greeting, hero and
      My schedule row go for managers; a manager with nothing scheduled gets
      the team sections without the card. _Done when:_ type-check, lint and
      dashboard tests pass; expanded panels still open; browser screenshots as
      `qa-super-admin` light and dark.
- [x] **Step 3 - Skeleton, docs, cleanup** - the admin skeleton matches;
      `docs/features/dashboard.mdx` "For Super Admins and Admins"; unused
      components removed. _Done when:_ docs gates pass.

## Testing

- Vitest for the figure helper and the manager branches in `DashboardView` /
  `UserDashboard` tests; browser as `qa-super-admin@dubgrid.test`.
