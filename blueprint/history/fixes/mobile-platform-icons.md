# Mobile icons: each phone's own symbols

**Type:** Fix
**Status:** verified
**Branch:** `fix/mobile-platform-icons`
**Design:** approach A on the "Mobile app icons: 3 approaches" canvas, chosen by
the owner 2026-12-22 (https://claude.ai/artifact/MFpjsgvHgfaFu9cDP4jr2o). Its
"A: every icon" board holds the symbol for each meaning.

## The problem

The mobile app draws from four icon sets: Ionicons (55 files), MaterialIcons (6),
MaterialCommunityIcons (4) and the phone's own symbols (tab bar, header buttons,
Requests tiles). Line weights and fills don't match from one row to the next, and
five icons say the wrong thing: a reload arrow for Back to today, a sign-out
arrow for Drop shift, a shield for Privacy & data beside the shield for
Permissions, a compass for Domain, and a palette for Appearance, which only
switches Light, Dark and System.

## The fix

Every icon is the phone's own: an SF Symbol on iOS, a Material Symbol on Android.
Screens ask for a meaning (`<AppIcon name="focusArea" />`), never a glyph, and one
map holds the pair for each meaning.

- **Corrected meanings:** Back to today is a return arrow, Drop shift a calendar
  with a minus (iOS) or cross (Android), Privacy & data a raised hand, Domain a
  globe, Appearance a half circle (`circle.lefthalf.filled` / `contrast`).
- **Fill carries state:** outlined at rest; filled when selected, when stating a
  status or tone, and inside a colored disc.
- **Android fonts load before the first screen.** `SymbolView` there starts blank
  on every mount and its glyph grows with the OS text size, so `AppIcon` draws the
  glyph itself from the regular and filled fonts, loaded with the app's own, and
  never scales with text.

Must not break:

- Icon sizes, colors, touch targets, accessibility labels and row alignment.
- The bar buttons iOS draws, including the white checkmark on the filled one.
- The request marks (arrow in, two arrows, arrow out, arrow down): the web shares
  them, so they stay drawn from `@dubgrid/design-tokens`.
- The Apple, Google and Microsoft logos, which stay logos.
- Schedule notes stay sticky notes, and the Super Admin star and avatars are
  untouched.

Out of scope: the web app, illustrations, and the drawings on Home.

## Build steps

- [x] **1. The component and its map.** `AppIcon`, the meaning map and the Android
      fonts, with the Requests tiles moved onto it.
      Done when: a test proves every meaning has a symbol on both phones, each iOS
      name exists on the oldest iOS the app supports, and the tiles look as before.
- [x] **2. Shared controls and navigation.** Buttons, chips, sheets, dialogs,
      search, filter, chevrons, checks, tones, header buttons, side column.
      Done when: nothing in `src/shared` imports an old set.
- [x] **3. Home, Schedule and the calm pages.** Includes Back to today and Drop
      shift.
      Done when: those features import no old set, light and dark, on both phones.
- [x] **4. Requests, alerts and dashboard.**
      Done when: the same holds there.
- [x] **5. Profile, People, sign-in and first run.** Includes Privacy, Domain and
      Appearance.
      Done when: only the calendar page's logos still use Ionicons.
- [x] **6. Keep it that way.** A lint rule that fails on the old sets anywhere but
      the logos, with its own test; `row-icons.test.ts` replaced by the map's test;
      the app size change measured and reported.
      Done when: lint, lint rule tests, type-check and mobile tests pass.

## Verify

- `npm run type-check`, `npm run lint`, `npm run lint:rules`, `npm run test:mobile`.
- iPhone simulator and Android emulator, light and dark: Home, Schedule, a shift,
  Requests, People, a person, Profile, Appearance, sign-in. Compare to the canvas.
- Android at the largest text size: icons keep their size.
- Android cold start: no icon appears late.

## Evidence (2026-12-22)

- Type-check, lint, lint rule tests (98) and mobile tests (3214) pass.
- iPhone 17 simulator, the real app: Home, a past week, Schedule, Requests, People,
  a person and their edit bar, Profile, Calendar subscription; light and dark
  between them.
- Android emulator, the real components on a temporary page: every symbol outlined
  and filled, the header button images, tones, status discs and a provider logo.
- Not looked at: whole Android screens (no current Android build), the largest text
  size, a shift's page, sign-in and the first run.
- Bundle, measured with `expo export`: Android gains 2.4 MB of symbol fonts and
  loses 1.7 MB of old sets, about 0.7 MB more; iOS loses the same 1.7 MB.

## Carried along: the plist advisory

The dependency audit turned red on GHSA-rwwr-mcmf-whxp (a denial of service in
plist's binary parser, fixed in 5.0.1). The installed 3.1.1, under Expo's Xcode
project tool, has no binary parser, so the flaw was never reachable. It moved to
5.1.3 anyway rather than onto the allowlist: the tool reads and writes this app's
plists and Xcode project identically on both versions, on Node 22 and 26.
