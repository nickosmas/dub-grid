# A white page, cards lifted by shadow, and a tidier People list

**Type:** Fix
**Status:** complete

## The problem

The phone app's light page was a grouped gray (#F4F4F8), with flat white
cards set apart only by their fill. Beside a messaging app's contact list,
the People list read heavy: 76pt rows of uneven height, every focus area
spelled out on up to two lines, a chevron on each row, dividers from edge to
edge, and Add on the left with Filter on the right. The owner prototyped a
cleaner list and a white page on the "People list refined" canvas
(https://claude.ai/artifact/6Gjed57qHj8sFJA1m7X2JX) and chose it, with other
pages' cards lifted by a shadow alone, no border (owner, 2026-12-20).

## What changed

- The light page and every sheet are white (`mobileColors.background`
  #FFFFFF, and the Home washes end on it). Dark mode is unchanged.
- A card in light mode carries a two-layer shadow and no border
  (`mobileElevationTokens.card`: 0 1 3 at 8% and 0 8 24 at 9%), on the page
  and in sheets; `flatInSheet` no longer cancels it. Every card style that
  was flat now spreads `mobileElevation("card", isDark)`; dark cards stay
  flat with their hairline.
- The phone's sign-in and code fields, borderless white boxes before, take
  the input fill so they still show on white.
- People: names in medium weight, a line under each name naming the
  certification's short form, the first focus area and "+N" more, dividers
  that start under the name, no chevrons, and the header puts Filter on the
  left and a plain + for Add on the right. Rows keep their 76pt height; a
  first pass at 64pt rows was undone the same day, and certifications were
  spelled out briefly before going back to the short form (owner,
  2026-12-20).
- The empty scenes' see-through ink is a touch stronger so it still lands
  on the scenes' gray over white.

## Checks

`contrast.test.ts` now holds the white page, the borderless card and its
shadow layers; `elevation.test.ts`, `home-wash.test.ts`, `shade.test.ts`
and `RootLayout.test.tsx` follow the new ground, and `PeopleScreen.test.tsx`
covers the one-line summary. Seen on the iOS simulator in light and dark:
People, Profile, a filter sheet.
