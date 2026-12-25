# Landing page pictures

The landing page shows the app's own screens rather than drawings of them. Each
one is a real component, rendered with invented people at a fixed date, whose
computed styles were written out as static markup:

- `pictures.json`: the markup in the page itself, by screen. `-m` is the phone
  layout. `staff`, `mgr`, `home` and `chg` are the mobile app's components.
- `builder-stages.json`: the Schedule Builder after its first press, loaded as
  that section comes near. Every frame is in one picture: `data-frames` says
  which of the listed `frames` a piece belongs to, and the page steps through
  them.
- `captures.css`: one class per declaration, shared by every picture, with the
  dark theme's value beside the light one, and the sizes each picture scales to.

These files are generated and must not be edited by hand.

## Refreshing them

`.github/workflows/refresh-pictures.yml` takes these again when a merge into
`dev` changes the app's screens, and opens a pull request if any came out
different. Look at the landing page in the preview before merging. By hand, with the
local database and `npm run dev` running, from the repository root:

```bash
npm run landing:pictures
```

It signs in as `marketing-demo@dubgrid.test` (from `seed.ts`), captures every
picture in both themes and at both widths, and rewrites the three files. Look at
the landing page before committing them.

- `PORT=3001 npm run landing:pictures` for an app on another port.
- `npm run landing:pictures -- --only day,phones` retakes some of them and keeps
  the rest from the last run on this computer. The names are `hero`, `day`,
  `hours`, `log`, `build` and `phones`.
- It needs Google Chrome. The phones need no simulator: the mobile app's
  components are drawn in the browser.

Each picture is drawn again without the app and compared with a real screenshot.
If one differs too much, or a button the page uses is gone, the tool says which
and leaves the files as they were. The two images are in the folder it prints.
Two runs of the same app give the same files.

The code is in `scripts/landing-pictures/`:

- `web/scenes.mjs` and `phones/main.jsx` hold what each picture shows. Everyone
  in them is invented, and nothing comes from the database. The Requests phones
  render the app's own Requests page in each state their buttons reach.
- `web/organization.json` and `web/people.json` are the facility and its staff.
  A new required field in the API's answers goes there or in `willow-creek.mjs`.
- `phones/symbols.json` holds the iOS symbols, which a browser can't draw. Add a
  missing one with `phones/trace-symbols.swift`.
- `snapshot.mjs` reads a screen into markup, `replay.mjs` checks it, and
  `compose.mjs` merges the two themes and writes the files.

## How the page uses them

Buttons that work carry `data-do` (what a press sets) and pieces that depend on
one carry `data-if` (when they show). `../landing-demo-state.ts` reads both, and
its test checks that each picture starts in its first state.
