# Fix: Home's glass header on the phone

**Type:** Fix
**Status:** complete

The phone Home gets the "glass hero" header the owner chose on the Home header
redesign canvas (https://claude.ai/artifact/PriJuo7MuMQocqEsqrmtHY, artboards
`GlassHero`, `GlassHeroDark` and the `State*` row), 2026-11-30.

### What changes

- **Page:** a brand-blue gradient runs from the top of Home into the page
  gray: `#2D5BE3` fading through soft blue to `#F4F4F8` in light, deep brand
  navy `#1E3A9E` to black in dark. Text on the blue is white.
- **Greeting:** today's date as a small spaced-caps line ("MONDAY, NOV 30"),
  then the greeting on two lines in large light type: "Good evening," and
  the person's first name. The greeting follows the time of day. The alerts
  bell is a frosted round button at the right of the "Good evening," line,
  with its unread count.
- **Hours:** the week's name in spaced caps ("THIS WEEK"), the scheduled
  hours in very large light type with the decimal and "h" fainter ("32.5h"),
  and a caption "4 SHIFTS · NOV 29 - DEC 5". Frosted round ‹ and › step the
  week, with a back-to-this-week arrow between them once you leave this week,
  pointing the way this week lies.
- **Switch:** My schedule | Team stays a segmented control, restyled as a
  frosted track with a raised segment. The owner chose a segmented control
  over tabs here, an exception to the 2026-11-10 tabs rule.
- **Hero card:** the same card with the same content, only white with dark
  text in light mode, and the dark surface in dark mode, instead of the blue
  gradient. Home only: the Schedule tab keeps its card.
- **Empty week:** the existing empty state, on the page, not in a card.
- **Unchanged:** the week list, the other sections, the Team view's content,
  and the iPhone Duo layouts (which keep their side column and own header).

### Decisions

- The header scrolls with the page instead of staying pinned: it is now
  about 300pt tall. The status bar text is white over the blue.
- The Team view's big figure is the team's coverage ("94%"), with its open
  gaps and the dates under it (canvas `TeamGlass`). With nothing to measure
  (no staffing needs, or an unpublished week) the dates sit beside the arrows.
- The switch is DubGrid's own segmented control in an on-blue style: the
  native iOS control can't draw white labels on the blue.
- A `Screen` with a page background and no pinned header clears the status
  bar itself, so it paints the background and scroll-to-top lands at the top.
- The greeting's name falls back to the linked staff record's first name.
- A week with no hours shows "0h" and "NOTHING SCHEDULED · <dates>".
- Inter throughout (the canvas's spaced caps are Inter, not a mono font).

## Steps

- [x] 1. Header logic in a pure module with tests: the greeting for the time
      of day, the date line, splitting hours into whole and fainter parts,
      the caption with the shift count, the week label.
- [x] 2. `HomeGlassHeader` component and the new Home gradient tokens (light
      and dark), with the frosted button and segmented styles.
- [x] 3. Wire it into the staff Home (`ScheduleScreen` scope "mine") and the
      admin Home (`AdminHomeScreen`), scrolling with the page, phone only.
- [x] 4. The hero card's surface appearance on Home, the Schedule tab
      unchanged.
- [x] 5. Status bar, dark mode, empty week, Team view and the away-week
      arrow checked on the simulator, with screenshots. Large text sizes were
      not checked on a device.
- [x] 6. Docs: the Dashboard page's description of Home's header, evidence
      re-recorded; type-check, lint and the mobile tests pass.

## Done when

- Home on a phone matches the canvas's states (on shift now, next shift
  later, next week, nothing scheduled) in light and dark.
- The Schedule tab, the Team view's content and the iPhone Duo are unchanged.
- Type-check, lint, the mobile tests and the docs check pass.
