# Fix: Mobile toasts look native on each platform

**Type:** Fix
**Status:** complete

> **Update 2026-11-02:** the platform forms and the icons shipped separately
> (#267 native sweep; `fix/filled-status-icons`): iOS has the glass capsule with
> a 28pt filled SF Symbol, and Android a snackbar in iOS's colours (not the
> inverse surface) with a 28dp filled Material icon and the title above the
> message. Still to build from this spec: step 1 (shared timing and actions),
> the screen-reader announcement and Reduce Motion, and removing
> `toastToneTokens`. Where the iOS and Android sections below disagree with
> what shipped, what shipped wins.

## The problem

The app's toasts (`apps/mobile/src/shared/providers/ToastProvider.tsx`, 50
`pushToast` calls in 24 files) are solid green, red, blue or amber cards at
the top, styled from `toastToneTokens` in `@dubgrid/design-tokens`. Every one
stays a fixed 4.5s, none can carry an action, and they look like neither
platform. The offline notice is the same red card.

## The fix

Owner decision (2026-10-31, inline prototypes): each platform gets its own
native form, and both use the web redesign's timing.

**iOS: Liquid Glass capsule at the top**

- A glass capsule centered just under the Dynamic Island (safe-area top plus
  a small gap), drawn with `GlassView` from `expo-glass-effect` (a new
  dependency; SDK 57 supports it, and the native iOS pass needs it for glass
  bar buttons too). Below iOS 26, a translucent surface with a hairline
  border instead.
- One line hugs its content as a capsule; a toast with a message becomes a
  rounded box (radius 24) no wider than the screen less 20pt a side.
- Lucide-matching icon at 20pt in the tone color on the title's first line,
  title in `bodyStrong` (15/22), message in `meta` (13/18) secondary. No
  colored fill.
- An action is a small glass button inside on the right (14pt semibold,
  brand blue, 30pt tall).
- Swipe up or tap to dismiss, as today.
- Success, warning and error fire `hapticNotify` (`src/shared/lib/haptics.ts`)
  when shown; info doesn't.

**Android: Material 3 snackbar above the tabs**

- Bottom, 12dp from each side, above the native bottom tab bar when a tab
  screen is showing and above the gesture area otherwise.
- Inverse surface (dark in light mode, light in dark mode), radius 4, at
  least 48dp tall, padding 16 left and 8 right, one text block in 14/20.
- No icon and no separate title: the title and message join into one
  sentence ("Couldn't change password. Your current password is
  incorrect."), clamped to two lines.
- An action is a text button on the right in a light brand blue (the inverse
  primary), 40dp tall.
- Swipe sideways or tap to dismiss. No haptic.

**Both**

- Timing from the web redesign: success 4s, info 5s, warning 7s, error 8s,
  any toast with an action at least 8s. `durationMs` still overrides, and
  `null` still means it stays.
- `ToastInput` gains an optional `action: { label, onPress }`; pressing it
  dismisses the toast first.
- One at a time with a queue, `dedupeKey` and the offline behavior
  unchanged. The offline notice takes the new form with a wifi-off icon (no
  icon on Android) and keeps its own dismissal.
- Screen readers hear each toast: `AccessibilityInfo.announceForAccessibility`
  on iOS, a polite live region on Android. With Reduce Motion on, toasts fade
  instead of sliding.
- Text follows the scaling tiers: title and message are reading text
  (`MAX_FONT_SCALE`), the action label is `fit="compact"`. Padding and size
  never derive from the font scale.
- The product font stays Inter on both platforms.
- `toastToneTokens` goes once nothing reads it (and the reference in
  `src/shared/theme/tokens.ts`). `testID`s `toast-notification` and
  `offline-toast` stay, so screen tests keep finding them.

**Must not break:** the `pushToast` identity guarantee (its comment explains
why it must never change), dedupe, the offline suppression and recovery
screen, and every existing call site's copy.

## Build steps

- [x] **1. Shared timing and actions.** Use `resolveToastDuration` from
      `@dubgrid/design-tokens` in `ToastProvider` (an explicit `durationMs`,
      `null` included, still wins), and add the optional action. Extend
      `ToastProvider.test.tsx`: each tone's default, the action floor, an explicit
      `durationMs` and `null`, and an action that dismisses then runs.
      **Done when:** `npm run test:mobile` and `npm run type-check` pass.

- [x] **2. iOS capsule.** Add `expo-glass-effect` (Dependency Audit must stay
      green), render the capsule with its fallback, haptics, the announcement and
      Reduce Motion.
      **Done when:** a fresh development build on the iOS Simulator shows each
      tone, a message, an action and offline, in light and dark, with
      screenshots.

- [x] **3. Android snackbar.** Render the snackbar above the tab bar or the
      gesture area, sideways swipe, the live region, then remove the old tone
      styles and `toastToneTokens`.
      **Done when:** the same check on an Android emulator passes, with
      screenshots, and `npm run lint` is clean.

## Verify

- `npm run type-check`, `npm run lint`, `npm run test:mobile`.
- iOS Simulator and Android emulator, light and dark, largest text size once:
  Profile > Security turns two-factor on (success with a message), a wrong
  current password in Profile > Password (error), a required field left empty
  (warning), Forgot password (info), airplane mode (offline). On iOS, the
  capsule sits under the Dynamic Island and the haptic fires; on Android,
  the snackbar clears the tab bar on a tab screen and the gesture bar on a
  pushed screen.

## Out of scope

- The web toasts (their own parked spec).
- Adding actions to existing calls; this only makes them possible.
- Changing any toast's wording.

## What shipped

- The glass capsule, the filled symbols, haptics and the Android live region
  shipped earlier (#267, #300). This fix finished the rest.
- `ToastProvider` takes each toast's time from `resolveToastDuration`: success
  4s, info 5s, warning 7s, error 8s, and at least 8s with an action. An explicit
  `durationMs`, `null` included, still wins. The offline notice keeps its own
  4.5s.
- `ToastInput.action` puts a button on the right of the toast. Pressing it
  dismisses the toast, then runs. No existing call adds one yet.
- iOS VoiceOver hears each toast through `announceForAccessibility`. Android
  keeps its polite live region.
- Toasts don't slide in, so Reduce Motion has nothing to change.
- `toastToneTokens` is gone; nothing read it.
