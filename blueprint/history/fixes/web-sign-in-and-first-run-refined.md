# Fix: Web sign-in and first run, refined

**Type:** Fix
**Status:** complete

Piece 4 of the "Sign-in and first run, refined" canvas (Design artifact
`b07b5556-c5b3-4cf3-b819-36978d69a7d0`), audit rows 19 to 27, approved by the
owner on 2026-12-12. Boards: `WebSignIn`, `WebWelcome`, `WebOnbSetup`,
`WebOnbStaff`, `WebOnbAdmin`, `WebOnbSA`, `WebOnbHolding`. Web only; pieces 1
to 3 (phone tour and alerts, phone sign-in, app links) ship separately.

## The problem

- **19** The domain step has no heading, a description in the card body and a
  small Continue beside the help link; the phone says "Sign in" and "Enter your
  organization's domain."
- **20** Staff onboarding is Welcome, then a separate "You're All Set!" page,
  under a two-step bar and a Skip setup link with nothing to set up.
- **21** Admins and Super Admins get Welcome, then Getting around listing the
  same pages again, then Done: three pages for one list.
- **22** First setup opens on "Welcome to DubGrid!" and "Let's Get Started";
  Title Case runs through it (Invite Team, Your Organization is Ready!).
- **23** The Invite step shows two filled buttons, so inviting and moving on
  compete.
- **24** A real bug: reloading mid-wizard shows the app instead of the wizard
  until the next sign-in. While permissions load, `usePermissions` already
  carries the token's org id but `isLoading` keeps the gate un-`gated`, so
  `OnboardingCheck` renders the app as a _settled_ decision and
  `appShownForOrgRef` latches it for that org. When the session settles the
  latch answers "app" before the entry gate is read.
- **25** Setup in progress, Getting things ready (bootstrap failure) and Not
  in an organization are three designs; the last has a gray filled Sign Out.
- **26** Onboarding steps are drawn with inline styles.
- **27** Nothing on web points staff to the phone app, where alerts live.

## The fix

- **Gate (24):** while a signed-in session is still settling, the gate's
  pass-through is _unsettled_ (never latches) and the gate holds its splash
  (the sign-in splash during a sign-in, the reload mark otherwise). The gate's
  own bootstrap query starts during that wait so the round trip stays in
  parallel with the permissions request. When this browser has a wizard in
  progress for the org (a saved step or frozen phase), the splash also holds
  until the decision settles, so a reload lands straight back on the saved
  step without flashing the page underneath.
- **Sign-in (19):** domain step gets the `Sign in` heading, "Enter your
  organization's domain.", a full-width Continue, and the help link centered
  under it. The organization step already matches and is unchanged.
- **Staff (20):** one page, centered: logo, "Welcome to {org}", "Your shifts,
  your requests and your team, in one place.", three rows (Your schedule,
  Shift requests, Your team), then Go to Dashboard, which completes
  onboarding. No step bar, no Skip.
- **Admin / Super Admin orientation (21):** one page: "Welcome to {org}", the
  role in a line ("You're an administrator here." / "You're a super admin
  here, with full access."), the pages they'll use (Super Admins add Admin
  management), Go to Dashboard. No step bar, no Skip.
- **First setup (22, 23):** "Let's set up {org}", "Four short steps, about
  five minutes. You can change any of it later in Settings.", Start setup;
  sentence case in cards and the step bar (Invite team). Invite: "Invite a
  teammate" is an outline, and the footer's one filled button reads Skip for
  now until someone is invited, then Continue (owner, 2026-12-13).
  Done: "{org} is ready", "Next, add your staff on People. Then build your
  first schedule.", Go to People.
- **Holding screens (25):** one card on the sign-in background for all three
  (logo, heading, line, Sign out outline + action filled, equal width, the
  sign-in footer links): Setup in progress / Check again, Getting things ready
  / Try again (offline line when offline), You're not in an organization yet /
  Check again.
- **Classes (26):** the shell, step layout and every step draw with shared
  `dg-` classes (`dg-btn`, `dg-onb-*` in the app stylesheet) instead of inline
  style objects; buttons follow the button rules (one filled per decision, no
  icons).
- **Get the app (27):** a card with a QR code under the staff page, rendered
  only when `NEXT_PUBLIC_MOBILE_APP_URL` is set. It is unset today, so nothing
  shows. The QR is drawn by a small in-repo encoder (no new dependency).

Must not break: the sign-in handoff splash, the config-to-orientation freeze,
billing redirects, setup-pending admission, item 26's subtree stability (the
page mounts once), and the existing onboarding E2E paths.

## Build steps

- [x] **1. Reload returns to the wizard (24).** Test first in
      `SetupLockGate.test.tsx`: permissions loading with the org id known, then
      settling with onboarding incomplete, shows the wizard (fails today). Fix
      `OnboardingGate`. Done when the new test passes and the gate suite is green.
- [x] **2. Holding card (25).** One `OnboardingHoldingCard` used by
      `SetupPendingScreen`, `OrganizationBootstrapRecovery` and `/onboarding`.
      Done when all three render the card with equal-width Sign out and action.
- [x] **3. Wizard pages (20 to 23, 26).** One-page staff and orientation
      flows, sentence-case setup, Invite and Done copy, steps on `dg-` classes,
      no Skip. Done when type-check, lint and the onboarding tests pass.
- [x] **4. Domain step (19).** Heading, copy, full-width Continue. Done when
      the login tests pass.
- [x] **5. Get the app (27).** QR encoder with tests, the card behind the env
      var. Done when the encoder's output decodes back to its input.
- [x] **6. Browser pass.** Every proposed board matched for staff, Admin,
      Super Admin, first setup and the three holding screens, light and dark, and
      a mid-wizard reload returning to the same step.

## Verify

- `npm run test:web`, `npm run lint`, `npm run type-check`.
- Browser: sign in as each role with onboarding forced incomplete (see the web
  onboarding capture recipe), screenshot each page light and dark, reload on
  step 3 of first setup and land on step 3.

## Outcome

- Browser pass on the local dev server (2026-12-13): the domain step, staff,
  Admin and Super Admin pages, first setup (Welcome, Invite team, Done) and
  the three holding cards matched their boards in light and dark. Signing in
  on step 3 (Structure) and reloading landed on Structure again, with no app
  link drawn at any point during the reload.
- Owner change during review (2026-12-13): the Invite step's filled footer
  button reads Skip for now until someone is invited, then Continue, since
  Continue beside Invite a teammate competed for the same intent.
- The staff page says "Your shifts on Dashboard" rather than Home, because
  the web's first tab is Dashboard. Button icons were dropped under the
  no-icons rule.
- Get the app shows nothing today: `NEXT_PUBLIC_MOBILE_APP_URL` is unset.
- `npm run test:web` (8,933 tests), `npm run lint` and `npm run type-check`
  passed; the onboarding, quickstart, invitations and home docs were updated
  and their evidence re-recorded.
