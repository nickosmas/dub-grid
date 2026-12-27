# Pictures of the app draw the Duo's Week menu and progress bars

**Type:** Fix

The picture helper draws the app in a browser. There, the open iPhone Duo's
Week menu fell back to a plain Week/Month switch, and a shift's progress bar
stayed empty, on the landing page's phone too. The app itself was right.

- `dropdown-picker.jsx` stands in for the iOS menu button, measured from the
  app: 48pt tall, in the glass tint the app gives it.
- `reanimated.js` draws a moving value where it ends.
- `chevron.up.chevron.down` is traced into `symbols.json`.
