# Help pictures explain the passage beside them

**Type:** Fix
**Completed:** 2026-12-27

The pictures on the help pages showed whole screens that didn't point at what the words were about. Now each is a close-up of what its passage explains, with its parts numbered and a key beside it (owner, 2026-12-27).

- Pictures stand after the passage they explain, on every help page where a screen helps. Passages about rules stay words.
- New screens: the shift panel's schedule notes, absence beside a shift and repeating form, assigning and adding open shifts, printing, bulk delete, the Schedule Builder with its suggestions and plan, publishing and discarding, preferences, importing staff, a pending invitation, an alert opened to Before and After, an activity log entry, privacy, deleting an organization, joining, signing in and a forgotten password, open editors in Settings, and the app's Requests tab.
- The parts are named by the app's own words in `scripts/guide-pictures/help-crops.mjs` and measured each time the screens are taken. Edges move until they cut through nothing. Hand-measured edges had failed a refresh (#1594) when a word grew.
- `merge-pictures.yml` merges refreshed pictures into `dev` once every check is green. It merges nothing but the generated picture files.
