# Landing page pictures

The landing page shows the app's own screens rather than drawings of them. Each
one is a real component, rendered with invented people at a fixed date, whose
computed styles were written out as static markup:

- `pictures.json`: the markup in the page itself, by screen. `-m` is the phone
  layout. `staff`, `mgr`, `home` and `chg` are the mobile app's components.
- `builder-stages.json`: the Schedule Builder's later stages, loaded as that
  section comes near.
- `captures.css`: one class per declaration, shared by every picture, with the
  dark theme's value beside the light one, and the sizes each picture scales to.

These files are generated and must not be edited by hand. When a screen shown
here changes in the app, capture it again in both themes.

Buttons that work carry `data-do` (what a press sets) and pieces that depend on
one carry `data-if` (when they show). `../landing-demo-state.ts` reads both, and
its test checks that each picture starts in its first state.
