# DubGrid - Project Overview

<!-- blueprint:source-hash a923c4fafd31f4b0ec6890ea2b9bb78b411589414e343382b662c0b4a5716d3b -->

> Multi-tenant employee scheduling for care facilities, delivered through a
> connected Next.js web app and Expo mobile app.

## Problem

Care facilities need more than a shared scheduling spreadsheet. Concurrent
editing, tenant isolation, role-based access, staff lifecycle changes, shift
requests, and auditable schedule history all require a connected system with
clear authorization and recovery behavior. DubGrid provides that system for
organization staff, managers, and platform operators.

## Users

- **Staff** - view schedules, submit pickup, swap, and call-off requests, and
  receive alerts on web and mobile.
- **Managers and Admins** - build and publish schedules, manage people, review
  requests, run reports, and configure the organization. Admin capabilities are
  assigned per person through a 25-permission set.
- **Super Admins** - have full control inside one organization, including Admin
  permissions and billing.
- **Gridmasters** - operate the cross-organization platform, including
  impersonation, platform audit, feature controls, and tenant lifecycle. This is
  an internal platform role, not an organization admin portal.
- **Organizations** - are isolated tenants with their own subdomain, data,
  settings, terminology, and subscription state.

## Features

Items appear in build-plan order. Every item has shipped except 40 and
73, which are in progress.

- **1** - Multi-tenant organizations with subdomain isolation and organization-specific settings.
- **2** - Four-tier RBAC with per-person Admin permissions.
- **3** - Week, two-week, and month schedule views with draft and publish workflows.
- **4** - Realtime editor presence plus optimistic conflict detection; advisory cell locks were removed.
- **5** - People lifecycle, departments or schedule areas, roles, and certifications.
- **6** - Pickup, swap, and call-off requests with approval events and snapshots.
- **7** - Shared coverage calculations and role-aware dashboard analytics.
- **8** - Staff hours, activity, and other reports with CSV and PDF export.
- **9** - Internal Gridmaster platform operations, impersonation, audit, and tenant controls.
- **10** - Stripe per-seat subscriptions with a 14-day trial beginning on first Super Admin login.
- **11** - Expo mobile access to schedule, people, requests, alerts, dashboard, and account surfaces, with deliberate web-only boundaries.
- **12** - Invite-only, pre-confirmed account creation and member onboarding.
- **13** - Web and mobile recovery, MFA/TOTP, and per-session organization isolation.
- **14** - Web and mobile notification inboxes.
- **15** - PDF, CSV, calendar, and print outputs where supported.
- **16** - Internal Test Sandbox using a cookie-selected cloned organization.
- **17** - Capability-aware People forms that hide scheduling or management fields when access changes.
- **18** - Mobile role eligibility and a canonical shared dashboard model and experience.
- **19** - Auth and onboarding correctness, journey coverage, resilience, security, and release qualification.
- **20** - An explicit, accessible control for removing an active schedule note.
- **21** - Resilient Settings display previews and content-aware configuration tables.
- **22** - Qualified, conflict-free staffing of open shifts through the normal draft workflow.
- **23** - Overflow-safe pills, chips, badges, and segmented controls across web and mobile.
- **24** - Inter for product UI, DM Sans for the wordmark and marketing headings, and tabular scheduling numerals.
- **25** - Shared web UI contracts plus route, role, state, viewport, theme, and zoom qualification.
- **26** - Removed duplicate Staff-page data loading.
- **27** - Cleared the stale publish-highlight state after publication.
- **28** - Removed duplicate published-range loading on the Schedule page.
- **29** - Removed duplicate dashboard request fetching and realtime subscriptions.
- **30** - Removed duplicate operations-report fetching.
- **31** - Made publish-difference highlighting work in Month and Mobile Day views.
- **32** - Made adjacent-day staffing overlap checks explicit and complete.
- **33** - Exercised the staffed-call-off finalization trigger with real publish behavior.
- **34** - Added final swap resolution alerts for an affected swap partner.
- **35** - Shared one reference-counted mobile shift-request realtime channel.
- **36** - Delayed the trial welcome until onboarding is complete.
- **38** - Unified mobile spacing, type, controls, dashboard, request exits, sheets, and qualification evidence.
- **39** - Made alerts navigate to their subject through one shared destination contract.
- **37** - Reconciled and applied the production migration suffix through 040 with scratch rehearsal and ledger verification.
- **41** - Invitation, credential, session, recovery, and security-notice hardening with Gridmaster grants that need fresh proof.
- **42** - Schedule notes on every schedule surface, each belonging to its shift.
- **43** - Complete person records for managers and one Gridmaster person page with two-factor lockout recovery.
- **40** (in progress) - Public and internal documentation accurate for `dev`, with permanent drift gates.
- **44** - Safe billing actions, Gridmaster billing controls and policy, and billing history.
- **45** - A worked shift plus an absence in one cell, such as D/Bereavement or D/E/Sick.
- **46** - Every shift change reads the same detailed way everywhere; organizations can hide change details and the publisher from staff.
- **47** - The Coverage panel becomes a staffing check of the draft, with exact suggestions that fix gaps or explain why none can.
- **48** - Coverage Check becomes the Schedule Builder, which fills and explains the draft for a period in one undoable change.
- **49** - Auto-build stays responsive, reads clearly, limits five days in a row, pairs days off, and follows shift preferences.
- **50** - An absence beside a shift covers the scheduled time that wasn't worked, before or after the work.
- **51** - People are Active, Away, Suspended or Offboarded, with a last day and return date; managers see who takes a seat.
- **52** - A whole-day absence on days in a row reads as one bar per week in the grid, labeled with its name and a count of days.
- **53** - Past days are finished: a past cell opens Correct this day, which fixes the published day with a reason.
- **54** - People away or absent all period sit last in their section, under a group row that folds.
- **55** - One staff page holds everything stored about a person, in tabs that follow one chosen period.
- **56** - The app feels built for each phone: native navigation, sheets and alerts, one DubGrid design, and a My schedule | Team switch.
- **57** - Every day a shift request touches is marked on the web grid while it waits and after approval; approvals count as changes in Highlight changes.
- **58** - The shift picker shows a person's shift and job preferences and warns, without blocking, when a choice goes outside an Only preference.
- **59** - On the iPhone Duo open or partly folded, every app page is a split view: the page as a list on the left and a useful detail on the right.
- **60** - Scheduling by hand, publishing and approving a request warn, without blocking, when someone goes past 5 days in a row, 5 days in a week or 40 hours.
- **61** - The web Home follows the phone's: a floating card with the greeting, the week's hours and the week day by day, beside a shift card with everything the shift detail holds; managers see their own week and their team's on one screen; a 2 Weeks | Month switch shows the month as the open iPhone Duo does.
- **62** - A published change to your shifts is news: Home says "Your schedule changed" once, What changed shows each day Before and After, and shifts carry no change tags.
- **63** - Alerts say what happened: a grouped list with no actions, filters, search or archive; the bell counts what's new, and nothing counts pending work.
- **64** - Day on the Schedule: a timeline of who works one day across every area, read only except that schedulers add open shifts.
- **65** - A shift is one thing, and so is its change: every shift keeps a lasting key, and a change is recorded per shift instead of per day.
- **66** - On the phone, Home on a day off is one calm page: a sentence read from the absence's name over a picture of the sky, with the next shift and the week a tap away.
- **67** - The landing page opens on a facility's spreadsheet wiped away to the same two weeks in DubGrid; every screen on it is the app's own.
- **68** - Tours of the real schedule and hands-on lessons in Practice Mode, for everyone, regular users included.
- **69** - Gridmaster roles: the Owner runs everything, an Administrator everything customers need, and Support, Security, Operations, Billing and Engineering each get one portal page for their job.
- **70** - What only the DubGrid team may know has tables of its own that only the server reads: the private half of the activity log, and who the Owners and Administrators are.
- **71** - Gridmaster is a console: a side menu, a dashboard for each role and sortable tables, with every page at its own address and sign-in pages of its own.
- **73** (in progress) - Gridmaster finds problems first: job history, email delivery, account cleanup, data requests, notes, messages to customers, a problem finder and setup progress.

Each item's parts, what each part shipped and its migration live in
`blueprint/build-plan.md` (the checklist) and `blueprint/history/` (the
archived specs). Read those when work touches an item; this overview keeps only
the current state and the rules later work must follow.

### In progress: item 40

Public and internal documentation accurate for `dev`, with permanent drift
gates. 40a to 40d, 40e1 to 40e3 and 40e4a have shipped. **40e4b, the
physical-device pass**, is planned: it needs a physical iPhone and Android
phone (Android evidence is mandatory) and is the only mobile evidence the 40e
gate accepts. Simulator and emulator evidence (40e4a) is recorded but not
counted.

## Product rules

Owner decisions that bind later work, by area. A dated rule replaces an older
one it names.

### Schedule cells and absences (items 45, 50, 52, 53, 54)

- A cell holds worked shifts, an absence, or up to two worked shifts plus one
  absence. It is always called an absence (2026-10-20).
- An absence beside a shift records scheduled time someone missed: they left
  early or arrived late. It shows the time it covers, sits in time order (first
  when they arrived late), joins a shift whose time it meets, carries no hours,
  and can't be saved when it covers no scheduled time. After a left-early
  absence the person takes no more work that day; an arrived-late one blocks
  only shifts that overlap it (2026-10-24, replacing the 2026-10-19 and
  2026-10-21 absence-last and rest-of-day rules). Design: "Absence beside a
  shift" canvas.
- A whole-day absence on days in a row, the day off absence included, draws as
  one bar per week in the Week and 2 Weeks grid with no lines inside, labeled
  "Vacation ×4" (one day shows just the name; names are never pluralized). A
  bar breaks at a different absence, a day with a shift, the end of the week,
  and a day changed in the draft. Each day stays its own cell: hovering draws
  dashed edges around it, hides the label and lights its column header, and
  its panel offers Remove this day or Remove all 4 days with one Undo
  (2026-10-26). The Away bar is drawn the same way. Design: "Absence runs in
  the grid" board.
- Days before today get a light wash, with shifts and absences at full color,
  and drag, paste, bulk delete, Auto-build and recurring fills never touch
  them. A past cell opens read only, showing the day as it stands, with one
  Correct this day button (2026-11-28) that opens the correction: shift and
  absence, an optional typed reason, and Changed from under a shift it
  changes. A correction changes the published day
  at once, sends staff no alert, logs the reason and marks the cell Corrected;
  hours and reports use it. It needs Edit shifts and Publish schedule. Admins
  correct the last 14 days, older days need a Super Admin, and a day someone
  could have worked can be corrected while they're away. Each correction is
  its own record, read by the activity log and the cell's mark; Publish
  History stays as each publish left it (2026-10-28).
- In the Week and 2 Weeks grid, anyone Away or on a whole-day absence every day
  on screen sits last in their section under a group row "Away all period · 2"
  that folds; folded, it names each person and why. The day off absence alone
  doesn't count, the group starts open, and each viewer's browser remembers
  folding it (2026-10-28).

### Shift changes (item 46)

- A shift change shows every field that tells the two sides apart (shift, job
  spelled out, 12-hour times with hours, schedule area, absence) under Before and
  After headings; the arrow is only for compact spaces such as push. Staff are
  assumed to have seen nothing between publishes (2026-10-20, 2026-10-21).
  Design: "Shift change display" canvas.
- Nothing about a change is said twice (owner, 2026-12-30). A day with nothing
  left shows one side headed Removed, as a day that had nothing shows New, never
  a Before with "No shift" after it. The shift panel says what a shift was only
  in Changed from: no Before and After above Save, in Correct this day or in a
  repeating shift. That a draft isn't published yet is the Schedule banner's to
  say, never the panel's or a hover card's. The schedule change email draws a
  card a day, with the day's sides and notes together and what changed in bold.
  Design: "Do shift changes need Before and After?" canvas
  (https://claude.ai/artifact/XAQiUCDQrY5Qp6P67d7FNj).
- Settings > Display decides whether staff see what each changed shift was and
  who published (both on by default); the server enforces it. Anyone who edits
  or publishes always sees both. A schedule-change alert never names the
  publisher.
- A name appears on the grid only where something is changing (owner,
  2026-12-14, retiring the Authors tool). A draft someone else made names its
  author at the cell's foot, online or not; the viewer's own drafts carry no
  name. After a publish, the publish brackets and Highlight changes name the
  publisher or approver, and the banner names the publisher when it covers
  one publish. The shift panel always tells editors who added and last
  changed a shift.
- Change tags read the same on the grid, the hover card and the shift panel
  (owner, 2026-12-08). Seven words: New, Changed, Removed, Picked up,
  Swapped, Given away (gray) and Called off. A tag sits on the shift it
  changed, paired by its lasting key; a removed shift is drawn crossed out
  where it was, never as a tag on the shift beside it, and a shift replaced
  by a whole-day absence reads as Removed plus New. The day off absence
  that something replaced is not drawn crossed out; alone, it reads Removed
  (2026-12-09). A draft's chip is a
  dashed outline and outranks a published change; in the shift panel a draft
  on a day that had nothing carries no chip, since it is the only thing
  there; the grid and hover card keep New to tell additions from edits
  (owner, 2026-12-08). On the grid a published New is only a green ring,
  never a chip (owner, 2026-12-14). In Highlight changes a day drops New and Picked up only when it had
  already passed when the change was published; one that has passed since
  keeps them, so the grid shows everything its banner counts (2026-12-15).
  In the hover card and panel a shift carries no chip when a line
  under it says what happened: a request banner, or a "Changed from" box
  under each changed shift, replacing the day's "Was". Before and After uses
  the same words and colors (New in green, Removed in red). Design:
  "Schedule change tags" canvas.
- A chip names a change only where something was published to compare with
  (owner, 2026-12-13). A draft on a day no publish has covered keeps its
  green dashed outline but carries no New, on the grid, the hover card and
  an Away bar; the draft banner counts published days only and otherwise
  reads "Not published yet", naming the days staff can't see. When the days
  on screen differ in publish state, a thin bracket over each run of days
  (not each week), on the section label's line, says what staff see; it
  fades where its days carry on past the view and shows only its icon when
  too narrow. Design: "Change badges from the ground up" canvas.
- Highlight changes always shows what a publish put out (owner, 2026-12-14):
  a period's first publication rings each of its shifts and absences green,
  the day off included, with no chip, and the banner counts them as new, so
  Show on grid never lands on a bare grid (absences too, owner, 2026-12-15).
  Turning it on, Show on grid, and moving to another period with it on
  scroll the grid to the first marked cell when it's out of view (owner,
  2026-12-15).
  A ringed absence keeps its own pill rather than joining a run's bar. Its
  schedule notes stay unmarked. The
  banner dates the publish where the organization is ("Published Dec 13,
  3:40 PM by you", or "Last published ..." across several), never "1 day
  ago". A removed shift drawn beside a whole-day absence grows its row, and
  the absence keeps its own stripes, color and name there.
- A bracket earns its place (owner, 2026-12-14). Not published yet covers
  only a run holding a draft; empty unpublished days get none, so staff
  never see a bracket. Published names when and who: "Published Dec 12,
  3:40 PM · Maria Lopez"; "Republished ..." when every day had gone out
  before, with the first publish on hover; "Last published ..." when the
  run's days went out at different times or some for the first time, with
  each publish's days on hover. With Highlight changes it reads "First
  published ..." the same way.

### Staffing and Auto-build (items 47, 48, 49, 58)

- Every staffing insight is measured on the schedule and must be exact. An
  approval publishes at once and replaces any earlier draft of the cells it
  writes, with a warning first. A person fits a gap when qualified and free
  that day (2026-10-21). Design: "Staffing check panel" canvas.
- Auto-build only fills: it applies recurring schedules, fills empty cells and
  puts back the draft's own removals. It never moves or replaces anyone already
  scheduled, never includes approvals, and has no rest rules yet (2026-10-22).
- Nothing gives anyone a shift that has already started, recurring schedules
  included, and no fix changes a day that has passed (owner, 2026-12-30). A
  recurring absence still fills today.
- It never schedules anyone more than five days in a row, unless the scheduler
  turns on "Allow a sixth day in a row" before generating (never a seventh,
  with a warning). It avoids going past 40 hours a week (Sunday to Saturday,
  fixed for the US, no setting) and does so only when nobody else can fill a
  gap, naming each person. Between people for a shift it ranks: days off kept
  in pairs (split only when nobody can fill the shift otherwise), shift
  preference, fewest weekends and nights, fewest hours (2026-10-23).
- Naming: Auto-build with a short plain description under the title, Build
  schedule (2026-11-30, replacing Generate schedule), Apply and Discard. The
  day off absence is a Schedule Rules setting pre-detected by name. The Tools
  item is Fill from Recurring Schedules (2026-10-22).
- The Schedule Builder stays quiet when there's nothing to do: no comparison
  line or Changes since publish while the draft matches what staff see, and
  with no shift short Auto-build offers no build and says why: every shift is
  staffed, nothing to do, and bulk delete clears a period to build again. Days that have started carry no short or over color
  (2026-11-30). When every day on screen is before today, Auto-build says the
  period has passed and points to Correct this day, and Import Previous
  Schedule, Fill from Recurring Schedules and Bulk Delete are disabled, with no
  note (2026-12-03, 2026-12-04).
- Scheduling by hand, a person's shift and job preferences show only in their
  shift editor: an info banner at the top of the picker, a "Preferred" or
  "Only" tag on the shift group, and, once a pick goes outside an Only
  preference, one warning banner under the shift, never a block ("Day Shift is
  outside Aisha's preference." then "Shift preference: Only Evening Shift").
  Absences and shiftless work never warn. Anyone who can edit shifts sees
  them. Not on the grid at rest, the open-shift picker or the Staffing check
  (2026-11-15). Design: "Shift preferences in the picker" canvas.
- Dragging or copying a shift shows who can take it (owner, 2027-01-02): everyone
  not qualified fades, only a day it can go to lights up, in blue, and a label by
  the pointer says what a drop would do. A refused drop glides back, and a toast
  says "Jane isn't qualified for the Supervising job." then what the job requires,
  naming the job as a job since an organization may call it anything. An Only
  preference or a work limit never blocks: the shift goes through with one amber
  toast. So a preference now shows on the grid too, but only while dragging or
  right after a drop or a paste. Design: board 7 on the "When someone can't take
  a shift" canvas (https://claude.ai/artifact/JrvpA9mftjnjoTEbXH2y3P).

### Web Home (item 61)

- Staff see which of their own days were corrected; nothing else about a
  correction (2026-12-01).
- The web Home is direction C of the "Web Home harmonized with mobile"
  canvas: a floating blue card on the left (date, greeting, week controls,
  the week's hours, the week day by day) and the shift card beside it. The
  shift card shows everything the phone's shift detail does and has no
  Details view. Managers see their own week and their team's on one screen,
  with Team coverage beside Your hours and no My schedule | Team switch
  (owner, 2026-12-01).
- The Home shift card shows a shift only as it is now; what it was is told
  once, in What changed (item 62, owner, 2026-12-05, replacing the "Was"
  lines and 2026-12-01's Before popup).
- Staff with nothing scheduled see a full-page empty state with no card. A
  manager with nothing scheduled gets no card but keeps the team sections
  (2026-12-01, 2026-12-02).
- A Home list shows only with rows: Open shifts for you and Your requests
  never draw empty, one alone takes the width, and none means no lists
  (owner, 2026-12-08, replacing 2026-12-02's "still see" both).
- A day with nothing of yours reads as the empty period does: an empty state
  that fills the height the lists leave ("Nothing scheduled today", the next
  shift under it), not a card. Under an empty day or period, "Who's working"
  shows the first faces and a count and opens the Schedule (Day view for a
  day); Home lists nobody, and the row is absent when nobody works (owner,
  2026-12-08). Design: "Working that day" canvas, web boards.
- The whole card scrolls (owner, 2026-12-30): its top shrinks all together as
  the days move up, until only the greeting on one line and the view switch
  stay, and the days take the room. Each part that leaves shrinks whole and has
  faded out before its room closes, so nothing ever looks cut off (owner,
  2026-12-30). It opens scrolled only as far as it takes to show the chosen
  shift, or today, and never half faded. Design: option A on the "Home card:
  collapsing on scroll" canvas
  (https://claude.ai/artifact/9dwuwLmJoT4Mm5TBxzGRua).
- A 2 Weeks | Month switch sits in the card, as on the open iPhone Duo; it
  replaces 61a's "always 2 weeks". Month keeps the card (the month's hours;
  staff see each shift type's count and the next shift, managers Your hours
  beside Team coverage and Needs you) and fills the page with the month:
  each day's shifts as cards in their own color, a whole-day absence run as
  one bar per week, days outside the month shaded. Clicking a day opens its
  shift card in a popup. Team sections stay in 2 Weeks (owner, 2026-12-02).
  Design: M2 on the canvas.

### Greetings and holidays on Home (owner, 2026-12-11)

- Home's greeting varies, on the phone and the web: by the hour ("Good
  morning," or "Morning," early, "Good afternoon," or "Hello," after noon,
  "Good evening," or "Evening," then "Hello," late at night), plus "Happy
  Friday," and the weekend's day, drawn once per visit to Home. No emoji, no
  exclamation, nothing presumptuous. Dates and hours are the organization's.
- A day worth a word always wins, and only holidays most Americans celebrate
  count (owner, 2026-12-11): New Year's Day, Valentine's Day, St. Patrick's
  Day, Easter, the Fourth, Labor Day, Halloween, Thanksgiving, Christmas Eve
  and Day ("Merry Christmas,") and New Year's Eve ("Cheers to 2027,"), plus
  Leap Day and the first days of the seasons (in the organization's time
  zone). From Dec 20 to 30, while Home wears the holidays, every greeting
  is a holiday one ("Happy holidays,", "Season's greetings,", "Warm
  wishes,"), never an everyday one (owner, 2026-12-20). Each day spells itself out in a few human, playful greetings,
  one drawn per visit ("Happy first day of fall," or "Sweater weather is
  here,", "Trick or treat,", "Grateful for you,", "Hoppy Easter,"), and
  its calm line is one "Enjoy ...!" ("Enjoy a spooky Halloween!",
  "Enjoy New Year's Eve!") (owner, 2026-12-11). Holidays of one
  faith or culture (Hanukkah, Diwali, Lunar New Year), Juneteenth, and somber
  or narrow days (Memorial, Veterans and MLK Day, 9/11, Mother's and Father's
  Day) are left out. One calendar in `@dubgrid/domain` serves both apps,
  worked out from rules for any year (fixed dates, nth weekdays, Easter by
  the Gregorian computus, equinoxes and solstices to the minute), never a
  list of dates that runs out (owner, 2026-12-11).
- On those days the phone's Home top wears the holiday's colors, light and
  dark, with a big drawing of its own beside the week's hours, cut to its
  own edges, while the week's arrows move to a row of their own under them;
  it scrolls with the page, never fading (owner, 2026-12-20, replacing the
  same day's fade on scroll), and never sits over the bell, the arrows or the
  switch (owner, 2026-12-20). The holiday's elements drift across the whole
  top, not only round the drawing (snow at Christmas and in winter, confetti
  by day and sparkles after dark at New Year, hearts, shamrocks, petals,
  leaves, stars, and bats after dark on Halloween), faint where they pass
  over words and controls and thinning toward the page (owner, 2026-12-20,
  `hero-ambient.test.ts`). Each
  day has two drawings, one dealt per visit to Home (Christmas Eve a
  fireplace with stockings on the mantel or Santa's sack of gifts, and after
  dark Santa's sleigh across the moon, Rudolph leading, or a snowy cottage
  with lit windows; Christmas a trimmed tree with gifts or a wreath;
  Valentine's two lovebirds perched on a branch with heart balloons and a
  heart an arrow runs through, or a love letter; Thanksgiving a turkey or a
  pie with a slice cut out; Halloween pumpkins and a spider or a candy pail, and after dark a
  ghost or a witch's hat under the moon; St. Patrick's a Celtic harp or a
  leprechaun holding up a gold coin; Easter a bunny among eggs or a basket
  and a chick; summer a sun in sunglasses or an ice cream, and after dark
  the moon or a campfire; the Fourth a Stars and Stripes on a porch bracket
  or a top hat, with fireworks after dark; Labor Day a hard hat on a
  toolbox or a grill; winter a snowman or cocoa; New Year's Day the year in
  big gold numerals or a tall clock tower striking midnight; New Year's Eve a
  year counter rolling the ending year into the new one or a clock a minute
  before midnight with the new year where its 12 would be; New Year's
  drawings read the year, their fireworks go off by day too, and none has
  champagne; owner, 2026-12-12, New Year's redrawn 2026-12-20). Each look reads the caption under the hours at least as well as
  the blue (`home-wash.test.ts`). Ordinary days keep the blue. The web keeps
  its card's colors.
- Signing in, recovery and the first run in the app wear the same day's
  colors, by the phone's own date since no organization is known yet: Home's
  own gradient down the whole page, with no card, the brand's blue on
  ordinary days (owner, 2026-12-21, option 1b, replacing the soft halo).
  The logo, the title and its line are white on the color; the title and its
  line sit beside the day's drawing, the same one while the app is open,
  which gives way at large text sizes, and the first run's slides keep their own
  previews instead. A slide's preview is the app's real screen as it is today
  (Home, a staff member's Requests, the shift page) in a phone or iPhone Duo
  standing on the page, never in a card, and Turn on notifications shows its
  lock screen the same way ("mockups should not be in white cards like login
  page forms, notification mockups", owner, 2026-12-22).
  A phone's foot melts into the page's own colors where it stands, a step above
  the dots, never into one flat color, and no half-faded words show under it
  (owner, 2026-12-26). Light: solid white fields, a button and links in the
  day's color. Dark: see-through fields, a white button and white links.
  What drifts on a holiday goes all the way down, barely there behind the
  form and in the day's deeper colors where the light page is pale. The
  colors turn pale by where the form starts, never by a share of the screen,
  and scroll with the page, so every word reads to AA on every day in both
  themes; messages and password rules sit on the fields' own fill
  (`day-page.test.ts`). A sheet over them, the privacy
  sheet included, wears the day's color too, while buttons on every page but Home stay
  blue (owner, 2026-12-26).
  The web's sign-in keeps its own. Design: "Sign-in screens in the day's
  colors" canvas.
- Drawings follow the hour where the organization is (owner, 2026-12-12):
  fireworks (New Year's drawings aside, owner, 2026-12-20), a moon, Santa's
  sleigh, a witch and bats show only once the sun is down, and nothing shows a rainbow. Nothing hangs on nothing: a thing
  rests on the ground with a shadow, hangs from the edge of the frame, or
  flies (owner, 2026-12-12).
- The calm page says the holiday on a happy day or a free today ("Enjoy a merry
  little Christmas, Nico!"), and its picture is then a whole scene of that
  holiday, its sky and land in the holiday's own colors but still a sky one
  could see (owner, 2026-12-24, replacing 2026-12-11's small touch in an
  ordinary picture's sky). One scene a holiday, by day and after dark: a
  dressed cottage on Christmas Eve, with Santa's sleigh on a night the moon is
  nearly full; the village tree on Christmas; a clock tower on New Year's Eve
  and mountains on New Year's Day, each with the new year in gold numerals; a
  garden of hearts and two lovebirds on Valentine's; a leprechaun and a
  cottage in clover on St. Patrick's; blossom and tulips for spring; an egg
  hunt at Easter; a beach in summer, with a campfire after dark; a house in
  bunting on the Fourth; a cookout by a lake on Labor Day; a park in full
  color for fall; a haunted house on Halloween; a harvest farm and a turkey on
  Thanksgiving; skaters for winter. Fireworks, ghosts, a witch and the sleigh
  show only after dark. Leap Day keeps an ordinary picture. In the dark theme
  the sky deepens to the holiday's own colors after dark, never to one blue.
  From Dec 20 to 30, as Home's top wears the holidays, a free or happy calm
  day says "Enjoy the holidays!" over Christmas's scene (owner, 2026-12-20).
  Words beside a holiday scene always speak of the holiday, so the scene shows
  only beside a holiday sentence, on Home, Team and a day's own page alike.
  The picture stays as it was for a sick day, grief, leave, a call-off and
  every other reading. On a page too short for it the whole scene is drawn
  smaller, never cut off or behind the words, and on the open iPhone Duo its
  land runs on to both sides (`holiday-scenes.test.ts`). Design: "Holiday
  pictures on days off" canvas
  (https://claude.ai/artifact/NM4ZFWGUVS7CD8pLzNUq5f).
- A greeting, and the calm sentence, never take more than two lines: past
  that every line shrinks together by measurement (`FitLines` on the phone,
  `useFitLines` on the web), never `adjustsFontSizeToFit`. Every shape of
  every drawing stands out from what lies behind it, on every sky at every
  hour in both themes (`holiday-art.test.ts`). Design: "Holidays
  on Home" canvas.
- In the calm pictures nothing floats on nothing (owner, 2026-12-13): what
  holds other shapes up (a wall under its roof and windows, the ground a
  figure stands on, a branch a bird sits on) clears 1.3:1 against what lies
  behind it, in both themes, by its fill alone; no shape gets a rim or
  outline, a snowman included (white by day on bluer snow, pale blue-white
  under the moon), and depth that holds nothing up keeps its soft look
  (`shape-contrast.test.ts`, which also fails on any stroked filled shape). A tall house or tower has a window on every
  floor across its width, some lit after dark.

### Alerts (item 63)

- The alerts page lists only what happened: newest first, grouped Today,
  Yesterday and Earlier, each row going to its subject, shift changes opening
  to Before and After, requests opening the request. No actions, filters,
  search, read controls or archive, and Needs you never appears there. A dot
  marks what's new since your last look and clears by itself; Show older
  pages back through the 180 days alerts are kept. Security notices are
  ordinary alerts (2026-12-05).
- An alert stays short: a list in it names three and how many more (a
  publish's days, departments), a line stops at three, and a shift change
  that opens to Before and After shows no line; the email keeps every item
  (2026-12-05).
- Publishing a schedule note added to or removed from someone's shift alerts
  them, with a push, naming the note and its day; it joins the alert about
  their shifts when those changed too, never a second one. Saving a note
  before publishing alerts nobody (owner, 2026-12-28).
- The bell counts what's new and clears when opened. Nothing counts pending
  work: Dashboard on web carries no count (owner, 2026-12-14, replacing
  63c's count beside Dashboard), and tab bar items never carry a count
  badge, on any platform (owner, 2026-12-06, replacing 63d's Home tab
  badge). Pending work shows in Needs you on the web Home and on the app's
  Requests tab.

### Schedule changes (item 62)

- A published change to your own shifts is news, told once (owner,
  2026-12-05). After a publish that changes your shifts from today on, Home
  on the phone and the web opens with "Your schedule changed" (how many
  days, who published, when) until you open What changed: each changed day
  as Before and After, the same card alerts use, a day that had nothing as
  New, a day with nothing left as Removed. Opening it marks it
  seen on every device (`schedule_change_views`, migration 156); someone never
  asked starts at their first look, so nobody opens the app to old news.
- The shift itself shows only what it is now: no "Was" lines, and its
  footer always reads "Published … by …", never "Changed" (owner,
  2026-12-05, replacing the "Was" lines under each field). Every shift
  detail ends with that line for everyone, staff included, beside a
  calendar with a green check: the last line of the app's shift card, and
  the very bottom of the web hover card and slide-over. A shift never
  published has none, and neither does a whole-day absence in the app
  (owner, 2026-12-10; the line itself 2026-12-09, replacing 2026-12-07's
  "no Published footer" in the app). Settings > Display still hides what a
  shift was, and the publisher, from staff (the date and time still
  show); What changed then says only New, Changed or Removed (2026-12-08).
- Cards, lists, the Month and the schedule carry no publish change tags; a
  removed shift is told in What changed, not drawn. An approved request's
  outcome (Picked up, Called off, Swapped, Given away) stays, with the shift
  it took away (item 57). The status line reads only Upcoming (your next
  shift), On duty or Away; Scheduled goes. A shift with no set hours reads
  Upcoming only before its day and has no status line on it (owner,
  2026-12-19). Highlight changes on the web grid
  stays the editors' tool. Design: "Schedule changes, from first principles"
  canvas.
- A period's first publication is where a later change starts from, never a
  change, in What changed, alerts and Home (2026-12-05); only Highlight
  changes rings it (2026-12-14).

### Changes per shift (item 65)

- A published or approved change belongs to the shift it changed, not the
  whole day; what a request did shows only on the shift it moved. Days stay
  the unit where people read days: What changed, alerts and email (owner,
  2026-12-07). Every shift keeps one lasting key through edits, publish,
  discard, requests and approvals, so nothing pairs shifts by guessing.
- What a request did reads under its own shift, never as a banner over the
  day or a "Shift:" prefix: a tinted banner with an icon for which way the
  shift moved and a line naming who approved it and when. Arrow in, green,
  for a pickup (from a teammate or as an open shift); two arrows, amber, for
  a swap; arrow out, gray, for a shift given away, since the person asked;
  arrow down, red, for a call-off (owner, 2026-12-22, replacing a minus that
  read as a stop sign). A shift given away or called off stays on the
  day crossed out with its banner, and the day repeats none of it above. The
  same on web and in the app (owner, 2026-12-07). Schedule notes likewise
  read under their own shift. Design: "Notes and request results on their
  own shift" canvas.

### Activity log (owner, 2026-12-09)

- Every audit log page (Settings > Activity Log, the staff Activity tab,
  Gridmaster's Audit log and person History card) reads each event as one
  sentence naming its subject; a person's own page leaves their name out,
  and the viewer is "you". The icon carries the category; no label repeats
  it. Columns are Time, Activity and By (Gridmaster adds Organization and a
  High risk tag); under 720px the time and By fold under the headline.
- An organization's log lists every visit by the DubGrid team, view only or in
  a member's account, as DubGrid access. It never shows who visited, their
  address or their reason, in the log, a search, an alert or the data API
  (owner, 2026-12-27, migration 187). What the team does names the team for that
  kind of work (DubGrid Support, Billing, Operations or Security), never the
  role of whoever did it, so nothing sets an Owner apart (owner, 2026-12-27).
- A schedule change is a day: a run's rows for one cell merge into the
  earliest Before and latest After, Added, Changed or Removed comes from
  those sides, and a day that nets back to where it started drops out. A
  publish lists each person's changed days and the notes it added.
- Before and After mark what changed on both sides, with an After mark that
  clears the 1.1:1 / 1.2:1 visibility rule. Settings, status, access and
  billing read as a Setting | Before | After table named by its section.
  The popup is one scroll with no By or Affected boxes, zero tallies or
  empty boxes. A level of more than three people or days starts folded:
  each person as one row with their count, each day as one row with its
  shifts and tag, opened one at a time (owner, 2026-12-14). "Show automatic updates" (on by default) hides what the
  system did on its own, whose runs group across one category.
  Design: "Activity Log redesign" canvas.

### Day on the Schedule (item 64)

- The web Schedule's view picker reads Day, 1 Week, 2 Weeks, Month. Day is a
  timeline of who works one day across every schedule area, stepping a day at a
  time, for everyone who can see the Schedule; it shows what the grid shows
  (drafts for editors, the published schedule for staff). It is offered at
  every width: on a phone it scrolls sideways with names pinned, like the
  grid (owner, 2026-12-06, replacing "not at phone width").
- The timeline starts at midnight, so the night before shows as it ends. A
  bar names its shift, its job unless it's the default, and times only when
  they differ from the shift's regular hours; an absence beside a shift
  shows the time it covers. Certifications stay beside names, there is no
  legend, areas fold, today has a now line, and work with no set hours sits
  in its own group naming its area.
- Day shows what a supervisor can't miss on the shift: "(Mentored)" after
  its name, not a pill, to keep pills few; each schedule note's name and
  color; and for editors a waiting request (with the grid's corner fold) and
  an unpublished change (New, Changed from, Removed). An Absent group lists
  who is off all day and why (an absence, or Away with the return date), each
  as a bar across the whole day; a regular day off isn't listed. The line
  above the table counts staff needed, requests waiting and changes not
  published (owner, 2026-12-06). Design: board B4.
- Day's table has no scroll bars of its own; the page scrolls, as with the
  week grid, and the hours pin under the toolbar. The red time sits on the
  hours' line, over any it meets, and an hour whose digits it covers hides.
  When it covers the next even hour, the hours after it turn odd, still two
  apart, until an even one fits; with no hour left after it, 12 AM marks the
  end (owner, 2026-12-09). Design: "Day view hour markers" canvas.
- Day is read only, except that schedulers add open shifts (shift, job, how
  many up to 10). It goes live on save, with nothing to publish (owner,
  2026-12-10, migration 171, replacing "to the draft, published with the
  period"). An added open shift means the day needs that many more in the area: it shows
  as an open shift wherever coverage gaps do, closes as anyone is scheduled
  into it, and nobody is alerted (owner, 2026-12-06). An unfilled one can be
  removed from Day or from its popup on the week grid, and goes at once, for
  staff too, with no publish (owner, 2026-12-10, migration 170); the popup
  says whether an open shift was added by a scheduler or comes from coverage
  requirements, and Remove never touches a requirement's. Staff can claim
  an open shift from Day (owner, 2026-12-10). Managers reach Day from Home. Design: "Working today on web Home" canvas,
  board B3.
- The week grid adds open shifts too: for anyone who can edit shifts, each
  area's Open Shifts row always shows while a day on screen can take one, plain
  until it holds an open shift, and selecting a day opens the same popup
  (owner, 2026-12-10). Once it holds one, every card is full width, and
  pointing at the row opens a line with a + under every day (owner,
  2026-12-29). Design: board E on the "Add open shift button directions"
  canvas.
- In Day, Add open shift is the last row of each area, under its people. An open
  shift always says how many people it needs, 1 included, here and
  everywhere else. In Day its row is named for it ("2 staff needed"), as is
  the line above the table; its bar names its shift and the job picked, even a job
  hidden on the grid, and its circle holds a person outline, never
  a plus that reads as a button (owner, 2026-12-10). Design: "Day view Add
  open shift" canvas, and "Day view staff needed".

### Work limits (item 60)

- Scheduling by hand, publishing, and approving a pickup or swap on web or
  mobile warn, never block, when someone would work more than 5 days in a
  row (counted across weeks and periods, the period before and after
  included), more than 5 days in a Sunday-to-Saturday week, or more than 40
  hours in that week. The counts are Auto-build's own; a worked day is a day
  with a shift. Warnings are on screen only: no alert, push or email
  (2026-11-27). Each is one plain sentence with its hours or dates under it
  ("Kevin Donovan goes into overtime." then "44 hours the week of Sun, Dec
  27."). Auto-build, Publish and approving a request, on web and phone, gather
  them in one amber box, a row per person
  with their face, that opens to their hours for each day (owner, 2026-12-23,
  direction A on the "Auto-build warnings" canvas). "Allow a sixth day in a row" stays an Auto-build option.

### Staff status (item 51)

- Statuses are named Active, Away, Suspended and Offboarded
  (owner, 2026-12-29, replacing "Archived", which is for organizations and
  settings); code keeps `inactive` and `removed`. Suspension, the return date,
  a planned status change and the first day are their own columns, so a
  Suspended person stays `active` and schedulable.
- Seats: an Away person takes one only while they can manage, a Suspended one
  always does, an Offboarded one never does.
- Anyone who can change a status can suspend, with the self and tier guards.
  Only a Super Admin offboards or restores a Super Admin.
- Suspension stops push and schedule emails (one notice email; in-app alerts
  still collect) and closes their open requests. Push and email go only to
  someone who can still sign in to the organization.
- Suspending or offboarding someone ends only their sessions in that
  organization (2026-11-13, replacing 51c and 51k's "everywhere").
- Schedule changes from a status go through the draft and publish with the
  period, except that taking someone off the grid (Offboarded, or Away with no
  return date) publishes the removal of their shifts from today on at once
  (2026-10-29).
- Any status change can start on a later date, Away and Suspended can end on
  one, and a new hire can start on their first day (2026-10-27). A last day
  offboards automatically. First day is offered only while it's ahead, or as Set
  first day for someone Active with no shift yet (2026-10-28).
- Staff copy names only their state and its date and calls the product "the
  app", not DubGrid (2026-10-26). A "requests only" state waits for a real
  need. Design: "Staff status across surfaces" canvas and the "Fine-grained
  removal in DubGrid" doc.

### Staff page (item 55)

- One People detail page holds everything stored about a person, web only, up
  to 1200px wide, in three tabs: **Overview**, **Schedule** and **Activity**
  (2026-10-29). A month stepper beside the tabs (arrows, Today, Dates for any
  span up to a year) sets the period; it opens on the current month and no
  choice is remembered (2026-10-30). Older `?tab=` links open the tab that
  holds them.
- My profile uses the same header and three tabs: **Overview**, **Schedule**
  and **Account**; old `?section=` links open Account at their heading.

### Settings lists and People pages (owner, 2027-01-01)

- A settings list shows each row's values with an Edit button, and a row opens
  an editor of its own: Archive at the left, Close or Discard and Save at the
  right. One row opens at a time and saves by itself. Handles to reorder always
  show; dropping a row only moves it, and Save order saves it (owner,
  2027-01-01). The setup wizard keeps one save a step.
- A closed job is its name over one line, "Nursing · 2 wings · All shifts",
  counting wings rather than naming them, and the whole row opens it: no Edit
  button, pills or who can work it (owner, 2027-01-01).
- A choice among a few places, such as wings, is a pill whose circle fills when
  it's chosen (`SelectableTag`). Every choice shows; none hides behind a menu.
  A name too long for one line wraps inside its pill, never cut short.
- A department with one schedule area never spells that area out, in
  Departments or Jobs. Choosing the department chooses it.
- Jobs keeps every option on screen and says what a reset goes back to. A new
  job starts at a role or a certification.
- A time is set with separate hour, minute and AM or PM menus, never one popup
  (owner, 2027-01-01). One not set yet reads "--".
- A coverage requirement has no maximum until someone sets one, and a maximum can
  differ by day, as the minimum does (owner, 2027-01-01).
- In the People tables every row is one line, with "+1" for what doesn't fit, the
  columns are evenly spaced, and Access role and Joined are columns of their own.
  Things chosen side by side never touch (owner, 2027-01-01).
- Cards at the top of a People page answer a question and do something: a count
  filters the list, a name opens that person. None repeats what the list says.
  The directory has Can be scheduled, Certifications, Away and App access; a
  person's page has Next shift, the month's hours and the month's absences. On a
  phone they are one row to swipe. The side panel has none. They stay short and
  together span the table's width: a list in one shows a few rows, only what
  someone holds, and counts the rest (owner, 2027-01-01).
- The side panel stays an editor, the faster way to edit someone.
- Design: "Settings and People redesign" canvas
  (https://claude.ai/artifact/2UNc728mVGQ1xXVYy3XKZ5).

### Shift, job and absence colors (owner, 2027-01-01)

- There are 30 presets and no custom color: 18 Standard and 12 Lighter, all soft,
  every two easy to tell apart in light and dark (`colors.test.ts`,
  `pill-colors.test.ts`). The server saves only a preset.
- A swatch is marked with the code of what already uses its color, or a dot when
  the schedule shows names. Shifts and general jobs share one set of marks,
  absences have their own.
- Changing a preset moves every saved color with it, so old and new never sit
  side by side, and two colors an organization told apart stay two (migration 220).
- Schedule notes keep their own colors, a custom one included.

### Shift requests on the grid (item 57)

- A waiting request marks every day it touches with a corner fold, not only
  the asker's: slate while a teammate must answer, amber while a manager
  must. A claimer's day shows the shift they would get as a dashed outline.
  The hover card and panel say what would happen and who asked or accepted,
  and when.
- An approved request counts as a change in Highlight changes, like a
  publish. Its chip, on the shift it moved, says what happened (Picked up,
  Given away, Swapped, Called off, New for the open shift a call-off leaves):
  green gained, amber swapped, gray given away, red called off (2026-12-08,
  replacing the per-day chip). The hover card and panel say who approved it
  and when, in the shift's banner instead of a chip. Web only (2026-11-14).
  Design: "Request marks on the schedule" canvas.

### Request search (owner, 2026-12-21)

- One search on the web and the phone finds requests by anyone on them, a
  date, day, weekend or holiday, a kind or outcome, and the shift, job, area
  or absence, alone or together ("diane swap dec 24"). Opened empty, it
  suggests days, kinds and people that would find something; a misspelled name
  offers the one it may have meant. Results are two lists, Waiting and Past,
  one row a request. `parseRequestSearch` in `@dubgrid/domain` is the only
  reading of what was typed.
- One design at every count, a single request included (owner, 2026-12-23,
  replacing 2026-12-21's plain view up to four): each section shows its first
  few, with its count and See all once it holds more, and the search shows
  whenever there is a request to find, waiting or past, on the web and the
  phone.
- On the phone, requests are a tile for each section with its count, the
  three soonest waiting on you with faces under Needs you (otherwise the first
  tile's soonest under its name; owner, 2026-12-23), then Past requests; a tile opens
  its section. Each tile's mark says what it holds, in the platform's own
  symbols on a colored disc: a tray with an arrow in for Needs you, an empty
  seat for Open shifts, a paper plane for Your requests, two people for Team
  requests; never a check or a plus, which read as done and add (owner,
  2026-12-21, direction A on the "Requests tiles: icons" page). A long list is plain rows on the page, never in a card and never
  with a button on every row: opening a row is where it is answered.
- Long lists group into big sections, not a heading a day (owner, 2026-12-21).
  Waiting looks ahead by the soonest shift (Today, Tomorrow, Later this week,
  Next week, then months); the past looks back by when it was answered, in
  Alerts' words. `request-periods.ts` in `@dubgrid/domain` names them for both
  apps. A section's heading never competes with a row's title: on the phone it
  is gray text of regular weight at a heading's size, straight on the page
  with no band; the web keeps a gray band with small quiet text. On the phone each row's date sits at the right
  of its title, or its time under Today, Tomorrow and Yesterday; the web keeps
  its date column, since its answers are at the right. A near day always
  carries its date, in a heading, a row or a swap's other shift ("Tomorrow,
  Dec 22", "Thu, Dec 24"; owner, 2026-12-23). A call-off's row leads with
  its absence in the organization's word, "Sick call-off · Day Shift",
  never trailing it after the area (owner, 2026-12-23).
- A row never repeats what its heading, tab or page already says, on web and
  mobile (owner, 2026-12-24). In Your requests no row says "You": it leads with
  what was asked and names only the other person ("Pickup", "Open shift
  pickup", "Sick call-off", "Swap with Owen Lee"; `describeOwnShiftRequest`).
  "You" stays in a list that mixes people, such as Past requests, where it
  tells rows apart. Rows under Open shifts don't say they are open.
- Between a swap's two names stands the app's own swap symbol, two arrows, in the
  gray of the row's second line, never a typed "↔"; a pickup offered to one
  person keeps "→", since the shift goes one way (owner, 2026-12-26).
- An alert about a request opens that request, waiting or past, on the web and
  the phone (2026-12-24). A request that was turned down reads Declined
  everywhere, never Rejected, and the button reads Decline (2026-12-24).
- A request runs until its shift starts, however far ahead it was asked; a swap
  until the earlier of its two shifts (owner, 2026-12-24, migration 178,
  replacing the 72-hour limit). A row counts the time left only in its last
  three days.
- A yes is final: whoever claimed a shift or accepted a request can't back
  out, in fairness to the person who asked. Every claim and acceptance is
  confirmed first (owner, 2026-12-24). A manager who said it may still approve
  the request, never decline it, and nobody answers their own request, a
  profile request included (owner, 2026-12-29, migration 207).
- Nobody takes a shift they don't qualify for (owner, 2026-12-29): a claim, a
  swap or a cover needs the job's roles and certifications as well as the
  schedule area. The web and the phone list only teammates and shifts that can
  go through, one shift at a time on a day with two, so nobody can pick one that
  can't; the server refuses it too, when it's asked for and when it's approved.
- An organization can turn off approval for pickups and swaps (Settings >
  Schedule Rules, on by default; owner, 2026-12-24, migration 179). Off, a
  claimed shift or an accepted swap goes on the published schedule at once,
  and says so before anyone confirms. Call-offs, anyone going past a work limit
  (item 60) and days with unpublished changes still wait for a manager.
  Everyone who approves requests is alerted to each automatic approval, one
  made because a manager is on the request included. Staff are told a work
  limit is why theirs waits, never that a day has unpublished changes. The test
  sandbox always requires approval.
- The open shift an approved call-off leaves is nobody's own request
  (2026-12-24, `isOwnShiftRequest`): whoever called off never sees it under
  Your requests, can't cancel it, and may decide a claim on it if they approve
  requests. Declining a claim puts the shift back up, tells both people so, and
  leaves no note on it for the next reader.
- Every request's asker's face is badged with its symbol, waiting or past
  (owner, 2026-12-23, extending 2026-12-22's past rows only): seen from the
  asker, arrow in for a shift taken, arrow out for one given away or offered,
  two arrows for a swap, arrow down for a call-off; in its color when
  approved, gray while it waits (nothing has happened to the shift yet) and
  when nothing changed (`describeShiftRequestMark`; A2 on the "Request
  history details" canvas). It shows on the web History and Requests lists,
  the web Home's request rows, and on the phone's rows, small cards, the card
  at the foot and the past request's receipt.
- Past requests on the phone lead each row with the asker's face and show
  how it ended as a pill where other rows show a date (Approved in green,
  Declined, Cancelled and Expired in gray). The native All | Approved | Not
  approved switch sits under the search only when it would split the list
  (owner, 2026-12-21, direction 2 with direction 5's filter on the "Past
  requests: 5 looks" boards).
- A row opens the request as a card at the foot: who asked, the shifts, how
  many others work them, and its answers. Pulled up, or that line tapped, it
  grows upwards into everyone else on the request's own shifts, one vertical
  list by shift, never the rest of the day, which isn't what changes (owner,
  2026-12-21); the answers never leave the foot, and it opens and folds smoothly
  (`RevealSheet`). The faces beside that line fade little by little the
  whole time they fold away to the left, and the line follows at the same
  pace, so its words never touch them (owner, 2026-12-21). Alerts and Home still open the request's page, and the open
  iPhone Duo keeps its right pane. Both show the same card, with who else
  works the request's shifts always open under it, since there is room
  (owner, 2026-12-26, option B on the "Request pane on the open iPhone Duo"
  canvas). Design: "Requests, many and few" boards,
  phone option B (https://claude.ai/artifact/UuQp1vaXSfLRK31vTCXxig).
- Every step a request takes is recorded with who took it and when: asked,
  a teammate's yes or no, a manager's approval or no, canceled, expired
  (`shift_request_events`, migration 175, written by the request's own
  trigger so every path counts). A manager's no to a claim is a step too, naming
  whose claim it was, and every answer touches only the shift it is about, by
  its lasting key (migration 177). On the phone a past request opens as a short
  receipt at the foot, not the waiting card: one sentence with its outcome
  pill, its shifts, each step with its date and time, and the decider's
  note; no buttons, no one else working, and it never pulls up (owner,
  2026-12-21, direction A of the "Past request, opened" boards). A manager's
  name shows only where the organization lets staff see the publisher.

### Account requests (owner, 2026-12-30)

- Name changes and account deletions look and answer as shift requests do, on
  the web and the phone, and `people-requests.ts` in `@dubgrid/domain` words
  them for both. What they have now is never repeated beside what they ask for:
  "Change name to Priya Raman" under their name.
- Whoever can answer one sees it before looking for it: Needs you on the web
  Home, a card on the person's page above every tab, an Account requests card at the top
  of People in the app (three rows, the longest waiting first), and a row with a
  filled amber clock under the contact buttons on the person's page there. The
  app's Home still lists no requests.
- On the web, requests open over the People directory in the same panel as Shift
  requests, from an Account requests button across from the title with how many
  wait. It has no page or side menu entry of its own (owner, 2027-01-01).
- Past ones stay a tap away: History on the web, and in the app the Past requests
  pill at the foot of the Account requests page, or of People while nothing waits.
  With no request ever made, nothing shows.
- Approving a deletion says what it does first and confirms who is asking.
  Nobody answers their own request.
- Design: "People requests" canvas
  (https://claude.ai/artifact/Kcfh66ULYyBXDuZ3LW9oZU).

### Mobile (item 56)

- One DubGrid design on both phones, native only where iOS, Android or the
  navigation library supply it (navigation bar, tab bar, search, system alerts,
  sheets, date picker, share, haptics). The app follows the industry standard
  for cross-platform apps rather than drawing each control per platform, and
  Android keeps DubGrid's brand colors rather than wallpaper colors
  (2026-11-09). A lint rule keeps platform checks out of screens.
- In the iPhone app a button that stands on its own, at the foot of a page, sheet
  or popup, is Apple's Liquid Glass, tinted with the color it already had. One
  that sits in a card, a list or a banner stays flat; the arrows that step weeks,
  in Swap as on Home, are round clear glass (owner, 2026-12-31, replacing
  2026-12-30's every button).
  Text links stay text. Android and older iPhones keep the solid fill.
- Every icon in the app is the phone's own symbol, SF Symbols on iPhone and
  Material Symbols on Android, named by meaning in one map (`AppIcon`; owner,
  2026-12-22). Outlined at rest; filled when selected, when it states a status,
  and on a colored disc. Appearance is a half circle. Calendar providers keep
  their logos.
- On a day with no work, My schedule on a phone is one calm page (item 66,
  owner, 2026-12-10): a sentence in the greeting's place, at the
  greeting's own size so Home reads the same worked, calm or on a holiday
  (owner, 2026-12-20),
  their name only in a wish ("Enjoy your vacation, Nico!", but "That week
  is all yours" alone, since a name on every statement reads stilted;
  owner, 2026-12-12), and at the foot a
  one-line pill naming the next shift's day and time. Its label is dealt like
  the picture, the next each time Home opens, from a set for how far off the
  shift is: tomorrow "See you tomorrow", "Up next", "Coming up"; later "Coming
  up", "Up next", "Next on your schedule". No label says "back" (owner,
  2026-12-11). "See you tomorrow" leaves only the time; arriving late it reads
  "Your shift" (owner, 2026-12-11, option A, one line). Every Home week
  reads the same top down: today's date and the bell, the sentence with a
  line only when it adds something, then the week's name, its range (its
  hours on a scheduled week) and the arrows, then My schedule | Team,
  left out on a week not published yet or one nobody works, where Team
  gives way to yours (owner, 2026-12-13); the bell and the arrows are round
  buttons with a fill of their own on every sky; no capitals. The foot holds only the pill, which opens the week holding the
  next shift over the calm page's own picture, the sentence still on top, the
  picture under a veil in its sky's own tone where the cards run, never
  black or white; a chevron-down button under the bell folds it back to the calm
  page, as the Home tab and Back do (owner, 2026-12-14, replacing
  2026-12-13 round 5's usual week view). No day in that week is marked on
  a phone, since the Upcoming card above already names it; only the open
  iPhone Duo marks the day its pane shows. The week's cards, mine and
  Team's, are smoky glass over a deep sky, wherever the page's words are
  light: navy at 30% with a thin white edge, white words and pale blue
  labels, so they take on the sky instead of glaring; over a pale sky they
  stay the app's theme's cards. Each reads to AA and stands out from the
  sky as every fill does (`scene.test.ts`; owner, 2026-12-16, replacing the
  same day's sky-tinted cards, option D, and 2026-12-14's day mark and dark
  cards over a deep sky). Design: "Calm week
  cards over the night sky" canvas, option E
  (https://claude.ai/artifact/YTtZTbzKUa7cCGmy2hSDQc). The week grows up out of the pill
  and folds back down into it, and simply appears with Reduce Motion on
  (owner, 2026-12-15). Who's working lives in the week
  view, never beside the pill, and the picture ends above the pill over its
  own ground (owner, 2026-12-13). On the sky, My schedule | Team raises its
  chosen segment as every segmented control does, light and dark (owner,
  2026-12-15). On an iPhone with Liquid Glass it is the phone's own segmented control,
  whose thumb turns to a clear lens as it slides, bending the labels under it
  (owner, 2026-12-23, replacing 2026-12-22's drawn glass, which couldn't bend
  them). Its track is iOS's own see-through gray with a hairline, faint white
  on a deep sky and faint dark on a pale one. At rest the thumb is solid:
  white in light, and in the dark theme the hue of the sky or holiday behind
  it, as bright on every one (`skyThumb`, `sky-thumb.test.ts`), never one blue
  for all (owner, 2026-12-22). Everywhere else the app draws the switch. On
  both the thumb can be dragged: it stays under the finger, settles on the
  nearer side or the way it was flicked, and the page changes only on letting
  go (owner, 2026-12-22). Every glass control over Home's colors or a calm
  picture takes the hue behind it as that thumb does, in light and dark: the
  Week | Month menu, the bell, the arrows and Today, in the page or in the
  Duo's side column, never gray (`glassTint`, `GlassSky.test.ts`; owner,
  2026-12-26). A pale calm picture keeps clear glass under dark symbols. On a
  holiday Home's own buttons and links wear the day's color too, with the
  switch's chosen label, Upcoming and the sheets Home opens
  (`home-colors.ts`; owner, 2026-12-26); what carries a meaning keeps its
  color (On duty, today's red, the hour squares, job pills), and the tab bar
  and every other page stay blue. The pill shows only on the
  week holding today, since on a past or later week it would read as that
  week's; there the foot keeps its place, empty. It is see-through like the
  round buttons (their frost and edge, Liquid Glass on iOS 26), its words in
  the ink that reads over the ground under it, with a stronger veil of the
  same family only where the frost can't hold them to AA, on Liquid Glass as
  its tint (`calm-pill.test.ts`; owner, 2026-12-13). The wording and picture come from reading the absence's
  _name_ and whether it was called off, is several days, or began mid-shift;
  it is never asked in Settings. An unknown name says "No shift today", and
  "Enjoy..." (the only lines with "!") never shows for a call-off or beside a
  day that isn't a happy one. An absence keeps its real name after its type is
  archived. The picture is a place that suits the kind of day, in the season
  and at the hour where the organization is, from its time zone (never snow
  in summer); the app never asks for a location. Its nature makes sense
  (owner, 2026-12-14): grazing animals stand on grass, or snow in winter;
  grass stays green from spring to fall at every hour of daylight; sand only
  at a beach, the dunes or a desert meant to be one; things live, bloom and
  fly in their own season and hour, the holiday scenes too, and no snow
  falls on a warm place (`nature.test.ts`). The moon shows its real phase
  for the day, lit on the right as it waxes and none within a day of new;
  Santa's sleigh crosses only a nearly full moon, and any other Christmas Eve
  night keeps the snowy cottage (`moon.test.ts`). Each time Home opens it
  deals the next place, never on a timer, and the words take a dark or light
  ink that reads over that picture (owner, 2026-12-11). In the dark theme the
  words and every control are the dark theme's own, and the sky itself
  deepens so a day still reads as day: deep blue overhead, sun and land lit
  (owner, 2026-12-11). A
  manager's Team keeps the same sentence, picture and switch on a day off, the
  team's week under the switch (owner, 2026-12-11), its cards over that same
  veiled picture as the opened week's are, never on the page's gray (owner,
  2026-12-15). One day has one look: My schedule, Team and the week the pill
  opened share one picture in one place and one sentence, and switching
  between them changes only what is under the switch; a holiday's
  scene is veiled behind the cards as any picture is, and no flake sits on the sun or moon (owner,
  2026-12-20, `scene.test.ts`). Opening the app never shows a guess: the
  launch splash stays until Home knows whether the day is calm and its picture
  is in place, 4 seconds at most, and past that the top is a neutral skeleton,
  never the blue or a holiday's colors that may turn out wrong (owner,
  2026-12-20). The open iPhone Duo
  keeps its split on a week with any shift of yours; a week with none, only
  absences included, is this same calm page across both halves (owner,
  2026-12-21, item 59), and a day with none picked beside the week turns
  the whole screen to that day's calm page (owner, 2026-12-22).
  Any day off in your week, past or ahead, opens on the same calm page: an
  absence by its name and dates, an unscheduled day past or today as free, and one ahead as not
  scheduled yet, never promised free ("Nothing scheduled on Saturday
  yet", "Your schedule is clear next week, for now"; owner, 2026-12-12).
  On that day page, who worked or is working is the
  see-through pill at its foot, just above the tab bar, never a card
  (owner, 2026-12-15); Home's foot has the next shift's pill and a day
  page's has Who's working, so the two never meet. A day page leaves for
  Home once the organization's day turns over, open across midnight or
  back from the background, so a new day never opens on yesterday's page
  (owner, 2026-12-15). A past week has no shift card, only its days
  (owner, 2026-12-10).
  A week on Home with none of your shifts, nothing scheduled or only
  absences, past, current or ahead, is the same calm page about that week:
  "Nothing scheduled next week yet", "You had last week free", "Enjoy your
  vacation!", "You were on vacation that week", in the past tense once it
  has passed and with "Enjoy" only for a happy week ahead; the week's dates
  and arrows sit on a card at the foot (owner, 2026-12-12). An empty week
  not known to be published (this week or ahead, with no shift of yours
  after it) promises nothing: it reads "No shifts yet" with "Your shifts
  show here once they're published." (owner, 2026-12-12).
  The calm page never leads with an absence's raw name (owner, 2026-12-12).
  It reads the name for the kind of time off (a regular day off, vacation,
  PTO or personal, a holiday, sick, bereavement, leave, jury duty,
  training) and says something warm in that time frame's own voice, one
  line dealt per visit like the picture from several per kind and frame,
  so the page rarely repeats itself (owner, 2026-12-12): looking back ("You had the day to
  yourself", "Hope the rest did you good"), in the moment ("Enjoy your
  vacation!"), or looking ahead ("Vacation starts Friday", "3 days until
  your time off", "Coming up: a long weekend"). Light time off and free days carry a
  little humor ("The couch has been notified", "Snooze button privileges
  unlocked", "Plot twist: no shifts today", "Order in the court", "Brain
  gains in progress"), and an unpublished week says its schedule is
  "still cooking"; sickness, grief, leave and an unknown name never joke
  (owner, 2026-12-12). A week holding today is the moment. Sick and
  bereavement days are said briefly and plainly, never naming the
  sickness or the loss and never counseling: "You're out today", "You
  were off that week", "No shift on Thursday" (owner, 2026-12-12).
  Call-offs are never cheered, and an unknown name stays neutral. Under
  the sentence a quiet line always names the absence as the organization
  spells it, with its days ("Vacation · Dec 14 - 18", "Sick · Called off"),
  even when the sentence says it too, and time with nothing on it reads
  "Unscheduled" (owner, 2026-12-13).
  The day page and a calm week show the season of the day they're about,
  never today's.
  Design: "Calmer absences on the phone" canvas.
- On every calm page the drawing sits centered in the open space under the
  words, never behind them (owner, 2026-12-16): Home, a calm week, a day
  page and Team measure where their words end and where the foot begins,
  and the picture moves down to center what goes on in it between them: a
  room's drawing, or outdoors everything from the sun, the moon or what flies
  down to the ground things stand on, with their shadows. Only plain near
  ground passes behind the foot, and it runs on to the foot of the screen as
  the picture drew it, stretched from where what goes on ends, never one row
  drawn out flat (owner, 2026-12-19). Every picture covers its whole frame,
  every phone, pose and pane, with no gap and no page color under the foot
  (owner, 2026-12-22, `cover.test.ts`). Where the open space is too short, nothing goes behind the
  words or the switch (owner, 2026-12-18): outdoors the sun or moon comes
  down until the picture fits, and a room's drawing keeps its top under the
  switch while its floor passes behind the pill. The picture holds still as
  the weeks step (owner, 2026-12-19): Home measures the open space under its
  top at its tallest (a two-line sentence, a quiet line, and the switch on a
  Home that shows it some weeks), and outdoors centers from the highest the
  sky reaches at that hour, never from the week's own moon. Nothing moves
  unless it must, and then smoothly.
- Away is only the staff status (owner, 2026-12-16). No status line says Away
  because of an absence: a day off, vacation, sick or any other absence card
  names its absence and carries no status line; On duty and Upcoming stay.
- Calm once the day's work is done (owner, 2026-12-16): Home on a phone (My
  schedule, and a manager's own view) turns to the calm page once today's
  last shift has ended, at its end minute where the organization is, live
  and on return to the foreground. A second shift later today keeps the
  card until it ends; a shift crossing midnight ends at its real end the next
  morning. When the next thing on the schedule is an absence, the sentence
  looks ahead to it in its kind's own voice, dealt per visit ("Your day off
  is tomorrow", "Vacation starts Friday", "3 days until your time off"; sick,
  bereavement and leave plain), never leading with its raw name, and the
  quiet line names it with its date ("Off · Thu, Dec 17"). When the next
  thing is a shift or nothing, it belongs to the free today ("That's a wrap
  for today", "Shift done, the rest of the day is yours"), its quiet line
  says when the shift ended, and a holiday's "Enjoy ...!" wins. The pill
  names the next actual shift, never an absence.
- Today is always red and a blue circle is the day you chose, in the app and on
  the web (owner, 2026-12-22): today's number is red, a red circle once it is
  also the chosen day, never blue. The web Schedule's week keeps its red circle
  over the blue tint, and on the web Home's blue card the red number sits on a
  white circle. One date box in both (`ScheduleDateTile`, `DateTile`), on shift
  cards, the shift page, requests and What changed: white with a fine edge and
  a soft shadow, dark gray in dark. Design: "One rule for both" on the "Shift
  page, restructured" canvas.
- The shift page on the phone (owner, 2026-12-22): its title is "Shift" and the
  card's corner holds the date box. A job is a colored pill wherever people read
  down a list looking for it, and on the one shift open on the phone: beside the
  shift's name in Your week and on Home's shift card, beside the person's name in
  Working with you and the web Home's Working with. It drops
  under the name only when it doesn't fit. Where one or two shifts are read in
  full (a swap's You give and You get, a request, the web hover card), and in the
  list of teammates to swap with, the job is plain text before the area (owner,
  2026-12-31). A teammate who works another shift
  too is one row, with their job on the shift you share. Area,
  time and schedule notes sit under small labels, the shift's length beside
  Time. Drop shift and Swap are both neutral. "Working with you" is a plain list
  on the page, never in a card, and its rows open nothing. Being offline is
  told by the toast alone, with no badge or line on pages. Design: "Shift page,
  restructured" canvas (https://claude.ai/artifact/RFwRh9mSrwV6puJS5w9rgW).
- A person's page in the app leads with Call, Message and Email as three round
  buttons with plain symbols, each named under its circle, Liquid Glass on
  iOS 26; Message opens the phone's own texting app (owner, 2026-12-22, option
  G). Design: "Person page: Call, Message, Email buttons" canvas.
- Every sheet has one layout (owner, 2026-12-27): the title centered, a round X
  at the right, Back at the left only past a sheet's first step, and the main
  action a full-width button at the foot, just above the keyboard, with its
  whole label. Two actions stand side by side there. No action is ever in the
  top bar, no sheet has a Cancel button, and explanations start where a field's
  text does. A long list scrolls behind the foot. A sheet that must be answered
  (Your privacy, Updated Terms, Two-factor was reset) has no X, a yes or no
  question is the phone's own alert, and a sheet never opens another sheet.
- Only a row that opens a page has a chevron; one that opens a sheet has none.
  Password asks for the current one first, then the code, then the new one,
  and what is typed can be shown (owner, 2026-12-27).
- Every row on Profile opens a page, and every one of those pages has one look
  (owner, 2026-12-27, `SettingsPage`): a flat DubGrid blue drawing, the page's
  name large and centered under it, one professional sentence on what the page
  is for, then white cards with no shadow on a soft gray ground (black, with
  gray cards, in dark). The bar holds only Back until the name has scrolled
  under it, and Save and Discard join it with an edit. Anything opened inside
  one of those pages is a sheet with no drawing, Signed-in devices included,
  whose one device and ways to sign out are steps of that sheet (owner,
  2026-12-27). In a drawing one object is one solid tone, a second object is a lighter blue, and the bell's dot is red. Design:
  "Settings in sheets" canvas, tab "Settings pages"
  (https://claude.ai/artifact/WPkKizVYbYp9vtK5nGwAry).
- Your own Profile shows your face as large as a person's page shows theirs,
  with no Edit button: Profile details is the one way in (owner, 2026-12-27).
- A small title over a card in the app is gray, the caption gray, on every page
  and form (owner, 2026-12-27), and there is none where the page's title or the
  rows already say it. A title that is itself what the reader came for, such as
  a shift's name on Schedule, stays dark, and one on Home's colors keeps the ink
  that reads there.
- Where the app steps weeks or months, Today sits to the left of both arrows,
  which never move as it comes and goes (owner, 2026-12-26). The iPhone Duo's
  side column keeps Today under them.
- Sign-in pages rise and settle with the keyboard in one movement, never frame
  by frame. The logo never moves: it is gone before the title is halfway to
  it, never over it, and what stays above the keyboard stays whole, never half
  faded (owner, 2026-12-26).
- No keyboard in the app has a Done button over it, a number pad or a note
  included (owner, 2026-12-26). The keyboard's own key moves on or submits, and
  a tap on empty space or a drag closes it, on pages and in sheets alike.
- The mobile app stays signed in until the person signs out; only web sessions
  end after 35 minutes idle (2026-11-08).

- The app's Home lists no requests, on any phone or view (owner, 2026-12-21):
  the Requests tab is one tap away and holds them all. That covers requests to
  answer or approve, your own, and open shifts to pick up. A shift with a
  request waiting on it keeps its line, since that is about the shift, and
  Team keeps its short shifts and the count of changes not published. The web
  Home keeps its lists, where requests are a panel inside Schedule, not a tab.

### iPhone Duo (item 59)

- Open or partly folded, every app page is a split view (Apple's Mail
  model): the page as a list on the left, keeping the closed screen's cards,
  and a detail on the right. The right pane is never empty: each page has a
  useful default until a row is tapped (People: the first person in the
  list). Partly folded, each pane fills its half and nothing sits in the
  fold. Closing keeps a picked row as a page pushed with Back; a default pane
  gives way to the list. The right pane's actions join the side column with
  the status bar and tab bar, so each needs a symbol. Held tall, the list
  narrows and goes compact. iOS only (owner, 2026-11-17). Design: "DubGrid
  on iPhone Duo" canvas.
- Content clears the side column and top rows line up with its camera; iOS
  ignores the portrait lock on the Duo, so the open poses always apply.
- Sign-in, the domain, recovery, two-factor, Turn on notifications and the
  first run split at the fold when opened out, with no card anywhere (owner,
  2026-12-22, "build it" on the "First run and sign-in redesign" canvas,
  replacing 2026-12-21's card on the right half and the first run centered on
  the fold): the logo, the words and the day's drawing on the left half, on a
  pool of the day's color that thins at one steady pace from the left edge of
  the screen to the right, which turns nearly as pale as a phone (owner, 2026-12-26); the form, preview or lock screen, the dots
  and the button straight on the page on the right half, clear of the
  keyboard. Every word reads to AA on the pool and where the form stands,
  every day, both themes (`day-page.test.ts`). In every pose fields carry a faint hairline in the
  day's color, the main button is a faded version of the day's color before it can be
  pressed (never gray), and nothing falls behind the page dots (owner, 2026-12-26). Opened out, each slide's
  preview is an iPhone Duo held wide showing the app's own split for it, and
  so is the lock screen; the words on the left follow the slide. Every
  mock-up matches the real app in that pose, from its layout and side column to
  its words (owner, 2026-12-26);
  `npm run onboarding:pictures`, run by CI, draws the slides beside the real
  screens and fails when one falls behind. No mock-up draws a crease. Closed, the first slide shows a closed Duo; otherwise a
  phone. Closed or held tall the pages are a
  phone's. Home wears the holiday's drawing beside the week, with its
  pieces drifting across the header, in every pose, Team and an empty week
  included; Month stays plain. On a short calm page a holiday's scene is
  drawn smaller, so nothing flies through the words.
- Week | Month stands left of My schedule | Team, and Team hides it but keeps
  its place, so the switch never moves or changes width (owner, 2026-12-22).
- Home's day pane: a worked day shows its shift cards, then Working with you.
  A day with no shift of yours picked, free or an absence, turns the whole
  screen to that day's calm page, never a page boxed into the pane (owner,
  2026-12-22, replacing the same day's calm page in the pane and the
  "Nothing scheduled {day}" empty state): its date, sentence and quiet line
  at the top left in the greeting's place, the week's hours and days under
  them over the picture, which stands in the right half and runs to every
  edge of the screen, and Who's working as the see-through pill at the foot
  of the right half. Picking a day you work brings back the day's own top. A week with none of your shifts is one calm
  page across both halves, partly folded too, as on a phone (owner,
  2026-12-21, replacing the empty state): the sentence in the greeting's
  place, the week's dates and the next shift's pill in the left half, and the
  picture standing in the right, its land running on under the words. A
  picture's one-of-a-kind things (a cabin, a pond, a bridge) are drawn once.
  Team keeps the sentence and the picture, veiled under its cards, and
  nothing at the top moves between the two. The pill goes to the week holding
  the next shift, beside its day. Month stays Month. No roster on Home. On a phone, a free day in Your
  week opens the same day as a pushed page, Who's working its foot's pill
  (owner, 2026-12-08).
  Design: "Working that day" canvas.

### Tours, lessons and the test sandbox (item 68, owner, 2026-12-23)

- If finishing it would change something or reach someone, it is a lesson, and
  runs in the test sandbox. Otherwise it is a tour of the real schedule. Both
  teach how the app works rather than hand out tasks, and never point at
  something that isn't on screen.
- A tour introduces the page, then goes down everything on it in the page's own
  order: every tab, and in Settings every section of the sidebar, never a
  selection (owner, 2026-12-24).
- A step introduces what it points at: titled with its name, then what it is
  and how it works, in two or three plain sentences, as a trainer would. It
  assumes the person doesn't know the feature, and still never says what is
  apparent by looking ("Each row is a person"). It never opens with an edge
  case and never calls a thing what it isn't, such as an absence a shift
  (owner, 2026-12-24).
- People learn by doing (owner, 2026-12-25, replacing Show me): a lesson's card
  never offers to do a step. What to do is one line of its own under the
  explanation ("Click Drop shift."), naming the real button, darker than the
  explanation and at its size, so it never competes with the title; and what it
  points at pulses three times, then rests. They type names of their own. Only after
  15 seconds on a step does a quiet "Do this step for me" appear. Focus goes to
  what the step uses, so a keyboard does it too. A step that is only read keeps
  Next and never tells anyone to click what they can't.
- Any active member can use the test sandbox, with the access they have in the
  organization and their own place on its schedule. A change to that access
  ends the sandbox.
- Every lesson's example works in every organization, for everyone (owner,
  2026-12-25). In their own sandbox the person is always at work, first day and
  Away included. What a lesson needs and the organization lacks is added to the
  copy only: "Practice Teammate" and a basic setup. The sandbox checks each
  lesson before it opens, and one it can't set up isn't listed there.
- Tours and lessons are offered on a computer only (owner, 2026-12-24): at
  phone width Learn DubGrid isn't in the menu or at the end of the welcome,
  so neither is the test sandbox, which can only be left there.
- The pictures at the top of a lesson's last window and the sandbox's first
  are color and shape only, so they read the same with codes or names: each
  acts out what the lesson was about once, quickly, and holds. Shifts are
  solid: in the sandbox's jar none passes through the glass (owner,
  2026-12-24, direction 4 on the canvas).
- The introduction to Practice Mode shows only until someone has been in once,
  from the account menu or a lesson; after that it opens at once (owner,
  2026-12-25).
- What people are told is one promise: "Nothing you do there affects your real
  schedule." Nothing explains how it works. The words are "Practice Mode",
  "Start practicing", "Reset Practice Mode", "Exit Practice Mode", "Keep
  practicing", "End lesson" and "End tour" (owner, 2026-12-25, replacing "Test
  sandbox", which code and these rules still call it).
- Keeping that promise means the sandbox sends no push or email, joins no
  calendar, and never renames the person's account.
- Design: "Web product tour" canvas.

### Help (owner, 2026-12-25)

- The help pages are for signed-in people only, never the public. Help at
  `/help` on each organization's address shows them on the web, from the
  account menu, where Help, Learn DubGrid and Practice Mode are one group
  between Profile and View as a User. On a phone it is in the menu.
- Each person gets only the pages and sections for what their access lets them
  do, in the page list, in search and by link. The server decides, so the text
  of any other page never reaches the browser. Page text stays in `docs/`.
- Help shows the app's own screens: a picture for each topic on its home, and
  beside every passage one explains (owner, 2026-12-27). It is a close-up of what
  the passage is about, its parts numbered, with a key that says what each one
  is; a rule that no screen shows stays words alone. The server chooses each
  picture by the same access, so nobody sees a button or page they don't have;
  where a manager's screen differs, a User gets their own version of it. A
  picture never cuts through words, an icon or a button (`crops.test.ts`).
  A phone's screen shows whole. A button that shrinks to an icon shows both ways,
  its words first, and marks that come in several colors all show. What a
  picture's key says must be exactly true of it. The heading on screen is marked
  under On this page, quieter than the page's title (owner, 2026-12-29).
- The pictures always follow the app by themselves (owner, 2026-12-27). A change
  to a screen that reaches `dev` has them taken again, their edges and numbers
  measured from the app's own words, and merged once every check is green
  (`refresh-pictures.yml`, `merge-pictures.yml`). Nothing about a picture is
  placed by hand.

### Web banners (owner, 2026-12-29)

- A banner on a page, panel or form is a plain card: the surface color, a fine
  edge and no shadow, the same 8px corners as the cards around it, neutral text
  and a 30px color icon, which alone carries the tone. A shadow is for what
  floats over the page, such as a panel, popup, menu or toast (owner,
  2026-12-30, replacing the soft shadow). Banners stack, never side by side.
- What DubGrid itself says (something switched off, a message to customers) is a
  tinted strip across the page under the header, one to a row, so it never reads
  as one of the page's own banners.
- What changes who you are or where you are (impersonation, View as a User,
  Practice Mode, being away) is a solid bar at the very top that stays there.
- Where a staff status, an invitation or a suspended or archived organization
  stands is one card, `StatusCard`, with a banner's corners: always white, its icon in color, a dashed
  gray edge for what is only planned.
- Banners, toasts and status cards draw `NaturalIcon`, a set of our own in
  natural colors. Everything else on the web uses Lucide.
- The Schedule has one banner for drafts and one for what was published, with
  the other weeks in a menu on it. Only when the week on screen has none do the
  other weeks get a banner of their own.
- Every close button on the web is an outlined circle (`CloseButton`).
- Design: "Banners from the ground up" canvas
  (https://claude.ai/artifact/D1XQLeZY1A2Td3zJBhAtYc).

### When DubGrid turns a feature off (owner, 2026-12-27)

- People are told plainly, never as their connection or their access: what is
  unavailable and that we're working on it. What still works is said only when
  they couldn't see it for themselves (owner, 2026-12-29). No time estimate and
  no "it's back".
- One quiet amber strip under the header says it across the web app, naming
  everything that is off in one sentence, to everyone it affects. Every feature
  that is off has one (owner, 2026-12-29): email and exports for
  everyone, staff included; billing for Super Admins, importing for people who
  manage staff, reports for people who open Reports. Practice Mode and View as a
  User show none. It carries the road barricade and can't be closed: it goes when
  the feature is back (owner, 2026-12-29).
- A control that is off stays in place, disabled, and says why. The phone app
  shows a full screen that opens the schedule on the web.
- While payments are off, nobody is locked out for a deadline that passed in the
  meantime. A lock from before stands. When payments return, a deadline that
  passed or falls within 7 days moves to 7 days ahead, and its Super Admins are
  told the date (2026-12-27). A subscription Stripe ends or marks unpaid
  meanwhile gets the same 7 days; one a Gridmaster cancels locks at once
  (2026-12-28).
- Open pages follow a switch by themselves, off and back on, within a few seconds
  and with no refresh; so do DubGrid's messages, and the phone app's full screen
  (owner, 2026-12-30, migration 217).
- Every switch says what happens when it is off, and turning one off shows the
  exact words people will read (`feature-outage.ts`, `platform-switches.ts`).

### Platform and security

- Gridmaster is a console (owner, 2026-12-27, item 71): a side menu that
  collapses to icons, Home as a dashboard and every list a table that sorts,
  searches and filters. Every role has the menu and a Home of its own, and every
  page has an address.
- Gridmaster's pages before sign-in and after sign-out keep their one card, over
  one of four backgrounds drawn for a control room (a schedule board, a network,
  instruments, panels). A different one is picked at random after each sign-in,
  sign-out and refresh, and it stays put partway through signing in. Pages inside
  the console stay plain (owner, 2026-12-28). `npm run team:backdrops -w
apps/web` draws the files.
- Gridmaster reads by organization (owner, 2026-12-28): anything that changes a
  person in one organization names that organization, and organizations are never
  listed one after another. Wherever their data is shown, a searchable list of
  them stays at the left with each one's count, "All organizations" first, and
  the chosen one's data sits beside it (a menu above the data where there isn't
  room). Tables with one row per organization stay tables. Accounts in no
  organization, team ones included, never mix with them: they sit in groups of
  their own under the list, still naming where the person was or was invited
  (owner, 2026-12-28). Design: option 1 on
  the "Gridmaster lists by organization" canvas
  (https://claude.ai/artifact/LkunZJ2cvu32UsmfQYwNAL).
- Each Gridmaster role sees only what its job needs; the Owner sees everything,
  with who has each piece of work (owner, 2026-12-26). Only Owners and
  Administrators keep the platform role in the database, in
  `platform_leads`, which only the server reads (item 70). Everyone else on the team is
  refused unless `platform-permissions.ts` allows it, checked by the endpoint,
  never by the token. A team account belongs to no organization.
- You can manage anyone below you on the team, never yourself, your equals or
  anyone above you; an Owner also manages other Owners. Customers never wait for
  the Owner: an Administrator does everything they need. Only an Owner adds or
  removes Administrators, changes default prices, turns billing off for
  everyone, or exports every organization at once. In an emergency an
  Administrator may deactivate another, which only an Owner undoes (owner,
  2026-12-26).
- Everyone on the team has two-factor. The activity log can't be changed or
  deleted, by the server included. High-impact changes stop at 20 an hour, and
  every Owner is emailed about team changes (owner, 2026-12-26).
- No single person can lock DubGrid out (owner, 2026-12-26): an Owner can reset
  another's two-factor, and the Administrator named as successor can become an
  Owner seven days after asking if no Owner refuses. The last resort is
  `internal/operations/owner-recovery.md`. Email about anything less urgent
  waits for Monday's summary.
- A background job that fails, stops partway or never starts tells the Owners and
  Engineering once, and Features and jobs keeps 90 days of runs. A step that
  fails inside a job calls `noteJobProblem`, so a run never reads as worked when
  part of it didn't (item 73a).
- Every email the app sends is recorded with what became of it: sent, delayed,
  delivered, failed, bounced, blocked or marked as spam. Support and Operations see it under
  Email, by organization, and an open invitation can be sent again from there.
  A sender passes `orgId`, and `invitationId` for an invitation, to
  `sendResendEmail` (item 73b).
- An account nobody can use is due for deletion: 30 days after it was made if the
  person never joined, 90 days after they left their last organization or the
  team. A daily job deletes those that are due, up to 20 a day, only while an Owner
  or Administrator has turned it on; it starts off, and stays off when the
  switches can't be read. It never deletes a terminated account or one with an
  open data request (item 73i). Either role can also delete by hand, with a
  reason. A record is saved first, so organizations keep their past staff and the
  names on their history, and Gridmaster keeps the person under Deleted. The
  email is free again, except a terminated account's (owner, 2026-12-28, item
  73c).
- Historical records are never altered (owner, 2026-12-28). Schedules, requests,
  past staff records and activity logs keep the names in them after an account,
  or all of someone's data, is deleted, and the app may show those names. Every
  deletion saves who the person was first (`keepAccountRecord`), and nothing
  deletes history by age. What a data deletion removes is the account, what only
  it used, and the person's email, phone and contact notes. The Terms and the
  Privacy Policy say so. An organization's history goes only when the
  organization itself is deleted.
- The one change ever made to a log entry (owner, 2026-12-29, item 73j,
  migration 204): its IP address and browser go after 12 months. A customer's
  name, email, action and time stay for good. Seven years on, who on the DubGrid
  team did something goes from log entries and visits, with what they typed and
  their address, and the entry stays, credited to the team ("DubGrid Support").
  What a team member's sign-ins recorded goes after 12 months, and their role
  records 7 years after the role ended. Only `remove_due_personal_details` does
  this, run daily, with the periods fixed inside it.
- A legal hold keeps all of a person's or an organization's records while a case
  or investigation is open, and stops their account or organization being
  deleted. Owners and Administrators start and end one on the person's or
  organization's page, with a reason; Compliance lists those open. Nobody sees or
  ends one on themself, and one on a teammate takes someone above them. Customers
  are never told: deleting says only to contact support. Alerts and email records
  deleted while a hold covers them are copied to `legal_hold_records`, which only
  the server reads, until the hold ends (migration 205). The originals still go on
  time, so nothing left in a list gives the hold away. A team note that is edited or
  deleted keeps its earlier text there too, telling nobody (migration 206), and
  whoever may handle a hold can download everything it keeps as one ZIP.
- Someone who asks for a copy of their data, or for its deletion, is recorded on
  their Gridmaster page the day they ask, due 30 days later. Owners and
  Administrators make the copy or delete the data there. Someone still in an
  organization is offboarded by it first, and a request turned down needs a
  reason (item 73d).
- The team keeps private notes on an organization or a person, seen by whoever
  can open that page and never by the organization. A note can be a follow-up,
  with who has it and a date, which waits on that person's Home; an Owner gets
  the ones left by someone who can no longer do them. The log says a note was
  written, never what it says, and a person's notes are part of a copy of their
  data and go when it is erased (item 73e).
- An Owner or Administrator can tell customers something across the top of the
  web app, in every organization or chosen ones, to everyone, managers or Super
  Admins, through a day they pick. Closing one hides that message only.
  The phone app doesn't show it, and neither does Practice Mode or View as a
  User (item 73f).
- Home finds records that contradict each other and says how to fix each: an
  organization with no Super Admin who can sign in, someone who left but can
  still sign in, someone active whose access is gone, and seats or subscriptions
  that differ from Stripe. Each goes to the role whose job it is (item 73g).
- An organization is being set up until its first published schedule. Gridmaster
  names the one step it waits on (a Super Admin joining, their first sign-in,
  schedule areas, shifts and jobs, certifications, roles, staff, the first
  publish) and how long ago anything last moved (item 73h).
- Gridmaster's logs show everything recorded, more than an organization's own
  log ever does: the address and browser, the role of who acted, and every field
  before and after (owner, 2026-12-26).
- A Gridmaster's writes to an organization's schedule, requests, publish and
  settings need an active impersonation of it (migration 075). The rule is not
  extended to staff, organization settings or discard, and impersonating never
  narrows a Gridmaster's powers (2026-11-13).
- An archived organization stays restorable by a Gridmaster for 90 days, then
  a daily job deletes it, its staff data and its own activity log, and each
  account left with no organization; DubGrid support's records of it stay.
  Delete organization offers Download your data (staff, published days,
  requests, activity log) and a Gridmaster can produce the same ZIP in the
  window. The Privacy Policy states the 90 days and the backup window
  (2026-11-13; shipped 2026-11-14, migration 142).
- DubGrid keeps its own records of an organization for good (owner, 2026-12-30,
  migration 219): its name and address, when it joined and left, its Super
  Admins' names, its subscription, seats and payments, the team's notes on it and
  when the team visited. `deleted_organizations` holds them, written in the step
  that deletes the organization's data and read by the server alone. It stores
  no customer email and not which team member wrote a note or visited. Gridmaster lists them under
  Organizations, Past, and billing history counts what they paid.
- Realtime reaches the apps only on private Broadcast topics (the
  organization, its schedule editors' drafts, the person, Gridmasters, and
  everyone signed in for DubGrid's switches and messages), one
  message per statement with no row data; nothing is published to Postgres
  Changes (2026-11-14, migrations 140 and 141).
- Public documentation covers customer behavior only. Gridmaster tooling,
  how Practice Mode works (Learn DubGrid says only that lessons run there),
  feature flags, migrations, environment variables, and internal HTTP
  endpoints remain internal.

## Data model

### Organization

- `id` (UUID) - tenant identifier
- `subdomain` (text) - organization routing boundary
- `name` (text) - customer-facing organization name
- terminology and configuration fields - organization-specific labels and
  settings, including what staff see after a publish (change details,
  publisher name; item 46f)
- `workspace_kind` - the only approved use of the word "workspace" in product
  data
- has many memberships, employees, schedule records, requests, notifications,
  and audit entries

### Profile

- `id` (UUID) - Supabase Auth user identifier
- has memberships in one or more organizations
- has sessions and account-level security, notification, privacy, and calendar
  preferences

### Platform lead

- one row per DubGrid Owner or Administrator (migration 190), read by the
  server alone; the working roles are in `platform_role_assignments`

### Organization membership

- `org_id` and `user_id` - tenant and profile relationship
- `org_role` - Super Admin, Admin, or User
- `admin_permissions` (JSONB) - the 25-key per-person Admin capability set
- onboarding completion and tour state
- archived and access state used by admission checks
- belongs to one organization and one profile

### Employee

- `org_id` and linked user identity where present
- department or schedule-area assignment, role, and certifications
- `employment_status` - active, inactive, or removed; only active staff can be
  scheduled and count toward billing. Item 51 names them Active, Away and
  Offboarded and adds suspended access, a return date, a planned status
  change with its dates (51g) and a first day (`first_day`, 51g4); an Away
  person keeps sign-in and counts toward billing only while they can manage,
  and a Suspended one stays active and schedulable but can't sign in
- scheduling and management access are independent capabilities
- belongs to one organization and participates in schedules and requests

### Schedule entry and recurring shift

- organization, employee or open-shift identity, date, shift, job, and absence
  facts
- a cell holds worked shifts, an absence, or (item 45) up to two worked
  shifts plus an absence for the rest of the day; item 50 makes that one
  absence cover scheduled time that wasn't worked, before or after them
- each worked shift has a lasting `shift_key` (item 65a) shared by its draft
  and published copies and carried by requests and approvals
- draft and published state with optimistic versioning
- snapshot fields are the source of truth for schedule-cell audit history
- recurring shifts generate bounded series through the normal draft workflow

### Schedule note

- organization, employee, date, note type, and the shift it belongs to
- draft and published state; every note records its author

### Day staffing need

- organization, area, shift, job and day, with the head count staff see and,
  only where a day's drafts schedule someone there, what it becomes once they
  publish (item 64b, migrations 161, 171 and 172)
- an open shift added from Day raises that day's requirement to its count at
  once; the draft count keeps people staff can't see yet from showing them
  extra open shifts

### Schedule change record

- one row per changed shift or absence in a day (item 65b): source (a
  publish or an approved request), person, date, the shift's `shift_key`,
  kind (added, removed, changed), the item before and after, and the whole
  day's before and after beside it
- an approval's row records the role its shift played (given, taken,
  swapped, called off)

### Shift request

- `org_id`, requester, optional target person, and related schedule entry
- `type` - pickup, swap, or call-off
- status, approval events, and immutable request snapshots
- belongs to an employee and organization

### Notification

- organization, recipient, type, read or archived state, priority, metadata, and
  optional action destination
- destinations are resolved through the shared domain contract

### Subscription

- organization, Stripe customer and subscription identifiers, seat count, and
  trial or billing state
- the trial begins on first Super Admin login, not at signup

### Audit log

- actor, action, target, timestamp, and organization when applicable
- organization activity is customer-facing; platform audit remains internal

### Auth session

- session identity, user identity, organization, assurance, and revocation state
- drives per-session JWT claims and live authorization checks

> Schedule snapshots, organization scope, and the effective sandbox-aware
> organization ID are security and history boundaries. Later work must preserve
> them.

## Tech stack

- **Monorepo** - npm workspaces and Turborepo across `apps/web`,
  `apps/mobile`, and 11 shared packages.
- **Web** - Next.js 16 App Router, React 19, strict TypeScript, and Tailwind CSS
  v4.
- **Mobile** - Expo SDK 57, Expo Router, and React Native.
- **Backend** - Supabase Postgres, Auth, Realtime, and Row Level Security with no
  ORM.
- **Data access** - direct Supabase clients on the server, TanStack Query v5 for
  client and mobile state, and the authenticated mobile HTTP API for application
  data. Mobile uses Supabase directly for Auth and Realtime, not application
  table CRUD.
- **Validation and auth** - Zod and locally verified JWTs through `jose`.
- **Scheduling UI** - `@dnd-kit` for web drag and drop.
- **Infrastructure services** - Upstash rate limiting, Stripe, Resend, Sentry,
  PostHog, and Vercel Analytics.
- **Testing** - Vitest, Testing Library, and Playwright.
- **Documentation** - Mintlify, with a source-derived inventory, an accuracy
  manifest whose pages carry evidence fingerprints, and `docs:check`,
  `docs:fingerprint`, and `docs:verify`.

## Monetization

DubGrid uses Stripe per-seat subscriptions, billed monthly. New organizations
receive a trial beginning on the first Super Admin login, then grace days
before the organization locks: 14 and 3 days by default, set by the platform
billing policy with per-organization overrides. An Away person takes a seat
only while they can manage; a Suspended person always takes one, and an
Offboarded one never does (item 51).

> TODO: exact per-seat prices and tier breaks remain unconfirmed.

## UI/UX

- Product UI and ordinary copy use Inter. The DubGrid wordmark and landing or
  marketing headings use DM Sans.
- The interface supports dark and light themes and uses shared semantic design
  tokens across web and mobile.
- Organization-configurable terminology must come from organization settings,
  never hardcoded defaults.
- "Organization" is customer-facing terminology. Code may use `org` or
  `organization`; "workspace" is reserved for the literal `workspace_kind`
  field. Customers say "schedule notes"; code keeps `indicator`.
- Schedule data uses tabular numerals on web; the mobile app uses Inter's
  proportional figures throughout (owner, 2026-11-02).
- Times shown to people are 12-hour (`7:00 AM - 3:00 PM`); a shift crossing
  midnight names both days (`Wed 11:00 PM - Thu 7:00 AM`).
- Mobile has native primitives and motion while preserving the same product
  hierarchy and accessibility contract as web.

Main web surfaces:

- public landing, demo request, legal, login, invitation, recovery, and reset
  routes
- the authenticated organization app for Dashboard, Schedule, People, Reports,
  Settings, Profile, Alerts, billing recovery, and onboarding
- a separate internal Gridmaster portal
- Route Handlers under `/api`, including the authenticated mobile API

Main mobile surfaces:

- role-adaptive Home, Schedule, Requests, People, and Profile tabs
- alerts, person and shift detail, dashboard drill-ins, security, MFA, sessions,
  password, calendar, notification, privacy, onboarding, offline, and recovery
  flows
- schedule authoring and publishing, reports, billing, Gridmaster operations,
  Admin permission editing, and organization settings remain web-only

## Deployment

- **Web host:** Vercel. `apps/web/vercel.json` pins the region and the daily
  trial-expiry, sandbox-cleanup, return-from-away,
  purge-archived-organizations, delete-unused-accounts, prune-notifications and
  remove-old-details jobs.
- **Build and start:** `npm run build` and `npm run start`; the root production
  build targets the Next.js web app.
- **Database:** Supabase-hosted Postgres with an immutable ordered migration
  stream. Migrations `001` through `004` are frozen. The repository is
  checksum-locked through `220`.
- **Production boundary:** migration `142` was recorded as applied to production
  on 2026-11-14. Read the live ledger with `npm run db:migrations:inspect`
  (read-only) before any release rather than relying on this line.
- **Background jobs:** Vercel hourly expires stale requests and invitations
  and reads push receipts, disabling devices Expo reports gone (F-273), and
  runs the seven daily jobs above. A GitHub Action repeats the hourly two every
  six hours as a backup. They require `CRON_SECRET`.
- **Health:** `GET /api/health`.
- **Feature controls:** Gridmasters turn a fixed list of features and jobs on
  and off through the platform UI.
- **Native boundary:** the repository contains an Expo application, but the plan
  does not claim signed builds, store distribution, or released native versions.
- **Documentation boundary:** Mintlify publishes `docs/`; public pages are
  verified against source before release. Production, provider, and
  native-release claims require separately dated evidence.

## Open questions

- Exact per-seat billing price points and tier breaks are unconfirmed.
- Deployment domain details are unconfirmed.
- Item 40e cannot complete until iOS and Android runtime evidence from
  physical devices is recorded (40e4b).
- The Privacy Policy promises a self-serve data export that no screen offers.
