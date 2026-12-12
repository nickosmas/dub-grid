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

## Follow-up (2026-12-11): a new picture each time

- The sky alone gives way to places: a beach, a harbor, a farm, a park and
  more, each kind of day with its own set. The season comes from the date
  where the organization is, so summer never shows snow and winter never
  shows blossom; the hour still comes from the sun.
- Each time Home opens (first open, coming back to the tab, or the app
  returning from the background) it deals the next place, so every place shows
  once before any repeats. The count is kept on the phone. Nothing changes on
  a timer.
- In the light theme the words read the colors behind them and take dark or
  light ink, whichever reads better; the smaller words take the first shade
  that still clears AA.
- The dark theme is the reader's choice of interface, so it decides the
  controls, never the picture (owner, 2026-12-11): the words are light, and the
  buttons, the Next shift pill, the switch and the cards are the dark theme's
  own, as on every dark page. A day still looks like day because the sky
  itself deepens, not a film over the picture: by day to a deep blue, most
  overhead and least at the horizon, with the sun and the land left lit under
  a light dim; dawn and dusk toward violet; a wall like a room with the lights
  low; night stays navy. A wet day's cloud deck deepens with its sky, so a long
  sentence never meets a pale band. Design: "Day in the dark theme" on the
  canvas.
- Under the open week only the picture's sky stays, held from where the
  sentence ends, so the cards and hours never sit over a figure; in the dark
  theme it darkens under the cards, to about half by the middle and under two
  thirds at the foot, so the day still shows behind them and never turns black
  (owner, 2026-12-11).
- Team keeps the calm page for a manager on a day off (owner, 2026-12-11): the
  same sentence, sky, bell and My schedule | Team switch stay put, and the
  team's week sits under the switch as the open week does, on the same held
  sky with the picture's ink. The down arrow goes back to the closed page on
  My schedule. Design: "Team on a day off" on the canvas.
- The drawings come from the "Calmer absences on the phone" canvas as one
  module, `calm-home/art/scenery.js`, so the canvas and the app draw the same
  pictures. `lib/picture`, `lib/deal` and `hooks/useCalmDeal` pick and deal
  them; `scene` holds the ink.
