# Learn DubGrid pictures

The previews in Learn DubGrid and the tour cards are the app's own screens,
taken with invented people at a fixed date.

- `pictures.json`: each screen as placed pieces, grouped by the part that can
  move on its own (a row, a day, a request).
- `crops.json`: the part of each screen Help shows, and where its numbers stand.
- `pictures.css`: one class for each style, with the dark theme's value beside
  the light one.
- `guide-picture.css` and `GuidePicture.tsx`: written by hand. They choose what
  part of a screen shows and what moves.

- `Shapes.tsx` and `shapes.css`: written by hand. The drawings at the top of a
  lesson's last window, and the jar on the sandbox's first. Each acts out what the
  lesson was about, once, in color and shape only.
- `jar.css`: how the shifts tumble in the jar, worked out by
  `npm run guides:jar`, which fails if one would pass through the glass.

`pictures.json`, `pictures.css`, `crops.json` and `jar.css` are generated and must not be
edited by hand.

The schedule is taken twice, by code (`schedule`, `built`) and by full name
(`scheduleNames`, `builtNames`). A preview shows the one that matches the
organization's Settings.

## Refreshing them

`.github/workflows/refresh-pictures.yml` does this by itself. When a merge into
`dev` changes the app's screens, it takes these, Help's and the landing page's
again, and opens a pull request if any came out different.
`.github/workflows/merge-pictures.yml` merges it into `dev` once every check is
green, so nobody has to step in.

Help's pictures move with the app too. `scripts/guide-pictures/help-crops.mjs`
names what each one shows, and each part it numbers, by the words the app uses.
Every run measures them again into `crops.json`, and moves a picture's edges
until they cut through no words. A part whose words are gone from the app leaves
the picture and its key, and the run's log warns about it: give it its new words
there, and its line in Help's `crops.ts` if what it does has changed. A screen the
scripts can't reach any more fails the run instead.

The committed pictures are the ones it takes. A Mac measures letters a few
hundredths of a pixel differently, so pictures taken by hand on one are for
looking at, not for committing. To take them by hand, with the local database
and `npm run dev` running, from the repository root:

```bash
npm run guides:pictures
```

`npm run pictures` takes all three sets.

The Help page (`/help`) shows these too, and has more of its own in
`features/help/pictures/`, taken with `npm run help:pictures`, which takes the
same options. Its `crops.ts` lists every picture Help can show and what its key
says, and `server/pictures.ts` says where each goes and who sees it.

It shares its sign-in, its invented facility and its page setup with the landing
page's pictures (`scripts/landing-pictures/`), and needs Google Chrome.
`PORT=3001 npm run guides:pictures` uses an app on another port, and
`npm run guides:pictures -- --shots <folder>` also saves a screenshot of each
screen to compare with. A name from `SCREENS` after the folder, such as
`people`, saves that scene's shots alone and leaves the pictures as they are. A slow
development server can time out: a production build (`next build`, then
`next start`) takes every screen in about two minutes.

What Help says about marks on the schedule (requests, drafts, a publish) comes
from weeks of its own in `help-marks.mjs`, where every mark stands on the first
three days: full names make the days so wide that a fourth is cut off.

Look at Learn DubGrid in both themes before committing. A preview is one part of
a screen, set in `REGIONS` or `OPENS` in `GuidePicture.tsx`, centered with the
same clear space on every side. A screen that goes on past its picture fades
there and is never cut.

The code is in `scripts/guide-pictures/`: `scenes.mjs` holds what the screens
show, `screens.mjs` reaches them (`help-scenes.mjs` and `help-screens.mjs` for
the ones only Help has), `crop.mjs` measures Help's pictures, `flatten.mjs` reads one into pieces, and
`compose.mjs` joins the two themes.
