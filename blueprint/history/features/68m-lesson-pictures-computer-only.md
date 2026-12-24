# 68m. Lesson pictures that act out the idea

The picture at the top of a lesson's last window was a crop of the app with a
check on it, which said little. Each is now a short drawing of what the lesson
was about. No migration.

## Shipped

- **A drawing for each of the 15 lessons and the test sandbox**, in color and
  shape only (owner, direction 4 on the "Web product tour" canvas), so it is the
  same with shift codes or full names. Each plays once in under two seconds (the
  jar in 3.8) and holds; with Reduce Motion only the finished picture shows.
- **The jar's shifts are solid.** `npm run guides:jar` works out how they fall
  and are shaken, and fails if one would pass through the glass or another,
  or jump between two frames.
- **Learn DubGrid on a computer only**: it is left out of the phone menu and the
  end of the welcome, and a guide ends if the window shrinks to a phone's width.
  The code that placed cards on a phone is gone.
- **Ways to view the schedule says only what is true**: Month explains its shift
  codes whichever way the weeks name shifts, 1 Week no longer promises times,
  and 2 Weeks says to scroll when the days don't fit.
- **The ring never sits over the Schedule's pinned controls**, in Day or Month.

## Decisions

- "Only show tours in desktop mode" covers lessons too: they use the same cards
  and the same list. On a phone
  the list was the only way into the test sandbox, so that goes with it; someone
  already in it can still leave from there.
- The one-time hint beside Publish stays at every width. It is a tip about the
  page, not a guide.
