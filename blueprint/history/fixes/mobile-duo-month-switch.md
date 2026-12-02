# Fix: Month's switch is quiet and stays put; large titles on Home's pages

**Type:** Fix
**Status:** complete

On the open iPhone Duo, Home's Month header drew My schedule | Team with the
segmented control's brand-blue thumb. It now uses a plain style: the gray
track with the chosen segment raised in the surface color and dark ink, as
iOS draws it, with no brand color (owner, 2026-12-01). Week and Team keep the
frosted control on the blue.

Switching between Week and Month keeps My schedule | Team and the Week |
Month menu in the same place and at the same size; only their colors change.
The switches keep Week's width over the day pane in Month too, sit in the
height of Week's date and greeting, and the menu keeps one width for both
labels.

Home's drill-in pages (Coverage, Open shifts, Overtime watch, Recent
activity, Pending approvals) take iOS's large title, which settles into the
bar as the page scrolls, as People and Settings do.

### Done when

- [x] Month's My schedule | Team has no blue: a white raised segment with dark text on a gray track.
- [x] Week and Month place and size the switches identically.
- [x] Home's drill-in pages have large titles.
