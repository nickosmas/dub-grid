# Learn DubGrid pictures

The previews in Learn DubGrid, the tour cards and the sandbox windows are the
app's own screens, taken with invented people at a fixed date.

- `pictures.json`: each screen as placed pieces, grouped by the part that can
  move on its own (a row, a day, a request).
- `pictures.css`: one class for each style, with the dark theme's value beside
  the light one.
- `guide-picture.css` and `GuidePicture.tsx`: written by hand. They choose what
  part of a screen shows and what moves.

The first two are generated and must not be edited by hand.

The schedule is taken twice, by code (`schedule`, `built`) and by full name
(`scheduleNames`, `builtNames`). A preview shows the one that matches the
organization's Settings.

## Refreshing them

When a screen shown here changes in the app, take the pictures again. With the
local database and `npm run dev` running, from the repository root:

```bash
npm run guides:pictures
```

It shares its sign-in, its invented facility and its page setup with the landing
page's pictures (`scripts/landing-pictures/`), and needs Google Chrome.
`PORT=3001 npm run guides:pictures` uses an app on another port, and
`npm run guides:pictures -- --shots <folder>` also saves a screenshot of each
screen to compare with. Look at
Learn DubGrid in both themes before committing.

The code is in `scripts/guide-pictures/`: `scenes.mjs` holds what the screens
show, `screens.mjs` reaches them, `flatten.mjs` reads one into pieces, and
`compose.mjs` joins the two themes.
