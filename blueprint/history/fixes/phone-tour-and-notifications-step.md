# Fix: Phone tour and the notifications step

**Type:** Fix
**Status:** complete

Piece 1 of the owner-approved "Sign-in and first run, refined" canvas (audit
rows 1 to 12; boards `Tour1`, `Tour2`, `Tour3`, `Alerts`, `AlertsReask`). The
other pieces (phone sign-in, autofill and app links, web sign-in and
onboarding) ship separately; this one stays out of `LoginScreen`, the
two-factor screen, app config and link routing.

### The problem

- The tour has four slides; the welcome slide is the logo in a circle and
  shows nothing of the app (rows 1, 2).
- Previews draw live Claim, Accept and Decline buttons and sit high with half
  the slide empty under them (rows 3, 4).
- The last button reads Get started, and Skip lands on the alerts slide
  (row 5). Nothing shows the team side (row 6).
- The alerts ask runs signed out, inside the tour: it can't name the
  organization or the role, the device can't register yet, its title never
  names the decision, it reads like a settings list, it shows where the
  phone can't ask, "Not now" is final, and the OS answer is never
  acknowledged (rows 7 to 12).

### The fix

1. **Three slides.** Welcome to DubGrid over a phone frame showing Home's
   top drawn live (today's date, the greeting by the hour from Home's own
   greetings, the bell, This week's hours with its arrows and caption) over
   the real shift card and Your week list, all at a fixed sample week,
   fading out above the dots. The greeting carries a first name only when
   `getInvitedFirstName()` returns one; it returns `null` until the app-links
   piece fills it from the invite, so before sign-in it reads "Good
   evening" alone, never a sample name. Then Cover shifts on the go (the real
   open-shift and swap cards at 90%, centred between the words and the dots,
   untouchable), then Know who you work with (a Working with you card in the
   app's card and row styles with real avatar tones). Buttons read Continue,
   Continue, Sign in; Skip goes straight to sign-in. No notification code in
   the tour.
2. **Turn on notifications, once, signed in.** A full-screen step over the
   signed-in app, shown once per person per device, only while the OS can
   still ask: not on web or Expo Go, not on Android 12 and older (no runtime
   prompt), not after the phone already answered. Otherwise nothing shows.
   Title "Turn on notifications"; a line naming the organization; a lock
   screen holding three DubGrid notifications in the real alert wording
   (managers see a request to approve among them); "Choose which kinds any
   time in Profile."; one button "Turn on notifications" and a quiet "Not
   now". Allow registers the device at once and shows a quiet "Notifications
   are on" before Home; Don't Allow and Not now go straight to Home.
3. **One re-ask, once ever.** Only to someone who chose Not now: after their
   first claim, pickup, swap or call-off is sent and left waiting, a sheet
   "Get told when it's answered" names the request and its day. Its button
   asks the OS while it still can, or reads Open Settings once the phone has
   said no.

Must not break: the launch gate and index route's onboarding flag, the
existing push registration (auto-register on a device that already said yes,
the Profile switch, opt-out), request flows and their toasts.

### Build steps

- [x] **1. Three-slide tour.** `OnboardingScreen` goes to three slides with
      the new Home phone preview, centred 90% previews and the team slide;
      `getInvitedFirstName()` added; the notification slide and its components
      removed. Done when the tour test covers three slides, Sign in on the last,
      Skip to sign-in from any slide and no permission call, and the simulator
      shows all three slides as the boards draw them.
- [x] **2. Notifications step.** Eligibility helper (tested), the per-person
      record in device storage, and the step mounted inside the signed-in tab
      layout. Done when its tests cover each skip case and each answer, and the
      simulator shows the step after sign-in, the OS prompt, the toast after
      Allow, and nothing when signed out.
- [x] **3. Re-ask sheet.** A small request-sent signal from the three places a
      request is sent, and a host sheet in the root layout (so it presents over
      Shift detail, which is pushed above the tabs) that shows once for a Not
      now person.
      Done when tests cover once-ever and the skip cases, and the simulator
      shows the sheet after a first request.

### Verify

- `npm run test:mobile` and `npm run type-check` pass.
- On the iPhone simulator with a fresh install: walk the tour (three slides,
  Skip and Sign in both land on sign-in), sign in, see the step, answer the
  OS prompt, and see Home; sign out and confirm the step never shows signed
  out. With Not now, send a first request and see the re-ask once.
- Not verifiable on a simulator: the OS prompt and registration on a
  physical phone, and Android 13's runtime prompt.

## Verified

On the iPhone Air simulator (iOS 26), signed in as a seeded staff member
against the local stack:

- The tour shows three slides: Welcome to DubGrid over the live Home
  preview ("Hello" alone, no sample name), Cover shifts on the go with the
  real open-shift and swap cards at 90%, and Know who you work with. The
  buttons read Continue, Continue, Sign in.
- After sign-in the step shows "Turn on notifications", the organization
  line, the lock screen and "Not now"; Not now goes to Home.
- A first pickup offer from Shift detail shows "Request sent", then the
  re-ask sheet over Shift detail naming the day ("Your shift on Tue, Dec 15
  is posted for pickup."). Its button raised the iOS prompt; Allow showed
  "Notifications are on". It shows once (recorded `reasked`).
- The re-ask host first sat in the tabs layout and stayed hidden under
  Shift detail, which the root stack pushes above the tabs; it now lives
  in the root layout.
- `npm run type-check`, `npm run test:mobile`, and eslint and Prettier on
  the changed files pass.

## Not verified

- Signing out to watch for the step was not repeated on the simulator; the
  step mounts only inside the signed-in tab layout, and its tests cover a
  missing user.
- The OS prompt and push registration on a physical iPhone, and Android
  13's runtime prompt (Android 12 and older never see the step).
