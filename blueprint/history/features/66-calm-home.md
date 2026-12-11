# Feature: A calm Home on a day off

**From build-plan:** feature 66
**Status:** complete

## Goal

A day off on the phone opened with an empty card and a list. It is now one
calm page: what the day is, the next shift, and the week a scroll away.

## Owner decisions (2026-12-10)

- Phone Home only. Absence types and Settings stay as they are: the words come
  from reading the absence's name against commonly known ones.
- Happy wording only for days off, vacations and holidays, never for a shift
  called off, and never when another day in the run isn't happy.
- A call-off mid-shift keeps the normal card until the person leaves.
- "Show full week" instead of "Earlier this week"; the next shift opens Shift
  detail, not a sheet.
- The picture follows the absence and the sun: up in the east on the right, low
  through the early morning, at the top at noon.

## Where it lives

- `apps/mobile/src/features/calm-home/lib`: `absence-name` (what a name means),
  `headline` (the words), `calm-home` (whether Home is calm right now, and the
  next shift), `sun` and `scene` (the sky, colors and where the sun stands).
- `components/CalmHomePage` and `CalmBackdrop`, used by both `ScheduleScreen`
  (staff) and `MyHomeSections` (managers).
- The mobile API names an archived absence type's days by their real name.

## Verification

Unit tests for the name reading, headlines, states, sun and text contrast on
every sky. Run in the iOS Simulator on Calm Haven in light and dark, morning,
noon, sunset and night, with the next-shift tap and the week list.

## Follow-up (2026-12-10): the days themselves

- A past week on Home goes straight to its days; its card picked the same
  weekday as today and called it Away. A week ahead with only absences does too.
- Your own whole-day absence opens on a calm page (`AbsenceDayPage`) instead of
  a near-empty Shift detail. A teammate's, and an open iPhone Duo, stay as they were.
- An unscheduled day opens the same page (`FreeDayPage`), saying "You're free",
  and keeps what the day offered. It says "No shift yet" for a week ahead with
  nobody scheduled, since its schedule isn't out, and "You're away" while Away.

## Follow-up (2026-12-10): the next shift opens the week

- The "Your week" pill and "Show full week" are gone. One pill at the foot,
  "Next shift", opens the next shift's card under the sentence, then the week's
  hours, arrows and days, all over the picture, which now stays still.
- The sentence and the card hold while the arrows change the week. The down
  arrow, the Home tab or Android's Back returns to the sentence alone.
- With no next shift the pill reads "Your week", or "Open shifts" in an empty week.
- The sentence takes the greeting's place and ends with the person's name:
  "Enjoy your vacation, Nico!" While the week is open the picture is land and
  sky alone, so nothing runs through its text.
- My schedule | Team shows only once the week is open (owner), or
  when there is no pill to open it.
