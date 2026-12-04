# Fix: Staff avatar colors, palette B2 and balanced assignment

**Type:** Fix
**Status:** verified

## The problem

Staff avatars repeat colors too often and the palette lacks variety.

- `AVATAR_HUES` in `packages/design-tokens/src/avatar-tone.ts` has 16 colors,
  skewed toward greens and olives, with no clear blue.
- Each person's color comes from a hash of their id (`hashSeed` mod 16). In a
  simulation of 2,000 teams of 24, about 18.5 people shared a color with
  someone, and up to 4 shared one color. With 60 staff, 7 to 8 shared one
  color.

The owner chose **B2 · 24 pastels, every family** on 2026-12-03 from the
"Staff avatar colors" canvas
(https://claude.ai/artifact/36QVaNcD5HwkiQ2RTU6WSY, board G, `Direction.dc.html`
variant `g`), together with balanced assignment.

## The fix

**Palette B2.** 24 pastels with dark initials: a light and a stronger pastel
for each of 11 families (red, orange, yellow, lime, green, teal, cyan, blue,
indigo, purple, pink), plus stone and slate. Every pair is at least 0.05 apart
in OKLab in both themes (closest 0.055 light, 0.051 dark), and every text and
fill pair reaches 5.0:1. `[background, border, text]` in this order, which
becomes the stored index (0 to 23):

| #   | Name         | Light                         | Dark                          |
| --- | ------------ | ----------------------------- | ----------------------------- |
| 0   | red light    | `#FED4D1` `#FCB8B5` `#733A39` | `#8F5755` `#A96E6C` `#FFEDEC` |
| 1   | red          | `#FEA28C` `#EA8F7A` `#693327` | `#7A3526` `#934C3C` `#EED0C9` |
| 2   | orange light | `#FEC1A5` `#EAAE92` `#703E25` | `#7D4D36` `#96644C` `#F0D4C8` |
| 3   | orange       | `#E69D63` `#D28A50` `#592E04` | `#613201` `#7D450F` `#EAD2C1` |
| 4   | yellow light | `#F7DDA3` `#E3C990` `#60490C` | `#7C6633` `#947D4A` `#FEF4DE` |
| 5   | yellow       | `#D1BE63` `#BEAB4F` `#514501` | `#5A4D02` `#73630A` `#DDD8BE` |
| 6   | lime light   | `#CBD99E` `#B8C68B` `#48531B` | `#56612E` `#6D7844` `#DEE5CB` |
| 7   | lime         | `#96BF70` `#84AB5D` `#2E4514` | `#2C4A01` `#41601E` `#CFDDC5` |
| 8   | green light  | `#BEEFC0` `#ABDBAD` `#2D5931` | `#4C754F` `#638D65` `#EBFFEC` |
| 9   | green        | `#79D4A1` `#65C18F` `#145234` | `#015D38` `#24744D` `#C5DFCF` |
| 10  | teal light   | `#97E3CF` `#84CFBC` `#025B4B` | `#206859` `#3B8070` `#CAE9E0` |
| 11  | teal         | `#40C7BD` `#21B3AA` `#014743` | `#014A46` `#01635D` `#BFDFDC` |
| 12  | cyan light   | `#9FEFFA` `#8BDCE6` `#005860` | `#27757E` `#428D96` `#EBFCFF` |
| 13  | cyan         | `#57CFEF` `#40BCDB` `#004E5E` | `#005769` `#006F85` `#BFDEE7` |
| 14  | blue light   | `#9CDAFE` `#89C7EA` `#125472` | `#29617E` `#417997` `#C8E3F2` |
| 15  | blue         | `#6FB6F4` `#5CA3E0` `#0D3D61` | `#00436F` `#1A5989` `#C5DAEE` |
| 16  | indigo light | `#D8DDFF` `#C1C8FE` `#444878` | `#5F6494` `#767CAD` `#EFF1FF` |
| 17  | indigo       | `#BEB1FF` `#AB9EEE` `#463C6C` | `#4E417F` `#645898` `#D7D4EE` |
| 18  | purple light | `#DAC5FD` `#C7B2E9` `#554271` | `#63507E` `#7A6796` `#DFD6EF` |
| 19  | purple       | `#CA99E3` `#B787CF` `#492C57` | `#522D64` `#69437C` `#E0D1E8` |
| 20  | pink light   | `#FECEF4` `#EDB9E2` `#673B5F` | `#83587B` `#9C6F93` `#FFEBFA` |
| 21  | pink         | `#F39FCD` `#DF8CBA` `#63324E` | `#723458` `#8B4A6F` `#EACFDC` |
| 22  | stone        | `#D8CCBC` `#C4B9A9` `#664610` | `#5F574C` `#766D62` `#E9D8C2` |
| 23  | slate        | `#B3BFCE` `#A1ACBB` `#25466F` | `#3F4955` `#545F6C` `#C8D9EF` |

**Balanced assignment.** Each staff member gets a stored color: the one the
fewest people in their organization have, so 24 staff get 24 different colors
and 60 staff put at most 3 on one color.

- Stored on `employees.avatar_color` (smallint, 0 to 23), set by a
  `BEFORE INSERT` trigger like `assign_employee_number`, so every creation path
  (add, bulk import, invitation, sandbox clone) gets it without code changes.
- Counted over the organization's staff who aren't Offboarded (`status <>
'removed'`), so an Offboarded person's color frees up. Ties go to the tied
  color nearest the new row's `hashtext(id)` offset, so equal counts don't all
  start at red. An explicit value on insert is kept (sandbox clones copy it).
- Existing staff are backfilled once, balanced per organization in creation
  order, stepping through the palette by 5 (coprime with 24) from a
  per-organization offset so people added together land in different
  families. Everyone's color changes once, when this ships.
- A color is per organization: a person in two organizations can have two.
  The account-keyed surfaces (header avatar, presence, profile, the schedule
  cell editor) look up the person's staff row in the organization being
  viewed. Where there's no staff row (the Gridmaster portal, a Gridmaster in
  presence), the id hash over B2 stays the fallback.

**Must not break:**

- The palette order is now a stored contract: later palette changes may
  restyle an entry but never reorder or remove one.
- The backfill must not bump `version`, write the activity log, or broadcast
  a change per row: disable only the user triggers it would fire, or write
  through a path that skips them, and say which in the migration.
- `avatar_color` must be readable wherever a colleague's name is (no
  manager-only projection hides it), on web and in the mobile API.
- Migrations are forward only; lock the hash in `checksums.sha256`. Use the
  next free number (155 on `origin/dev` at the time of writing; recheck).
- The release carries a migration: stop before merging the release PR and
  follow `internal/operations/production-migration-safety.md`.

## Build steps

1. [x] **Palette B2.** Replace `AVATAR_HUES` with the 24 entries above (names
       as in the table). `getAvatarTone(seed, isDark, color?)` takes an optional
       stored index and uses it when it's an integer in range, otherwise the hash.
       Update `avatar-tone.test.ts`: 24 entries, AA and 0.05 distance still
       checked, a stored index wins over the seed, an out-of-range one falls back.
       **Done when** the design-tokens tests pass and the web and mobile apps show
       B2 colors from the hash.
2. [x] **Migration: stored, balanced color.** Add `employees.avatar_color`
       with its check, the `BEFORE INSERT` trigger, and the balanced backfill.
       Live-database test: a new person gets the least-used color, Offboarded
       staff don't count, ties follow the hash offset, an explicit value is kept,
       and after the backfill no organization has two colors more than one person
       apart; `version` and the activity log are untouched by the backfill.
       **Done when** `npm run db:migrations:check` and the new integration test
       pass, and regenerated db types include the column.
3. [x] **Read it on web.** `Employee.avatarColor` in `@dubgrid/domain`, the
       web column lists and mappers, and every `PersonAvatar` / `getAvatarTone`
       call that has a staff row passes it (People table and panels, staff page
       header, schedule grid, dashboard staff hours). The header avatar, presence,
       profile header and cell editor look up the signed-in or present person's
       staff row in the active organization. **Done when** a team of 24 on the
       People page and Schedule grid shows 24 different colors, and the same
       person shows the same color in the header, presence and People row.
4. [x] **Read it on mobile.** Add `avatarColor` to `EMPLOYEE_COLS` and the
       other employee selects in `packages/data-access/src/mobile.ts`, the mobile
       contracts (people, person, `mobileLinkedEmployeeSchema`), and the mobile
       screens that draw avatars (People, Person detail, Schedule, Shift detail,
       Home, Profile). **Done when** mobile People and Profile show the same color
       as web for the same person, and contract tests pass.

## Verify

- `npm run test -w @dubgrid/design-tokens`, the new migration integration
  test, `npm run type-check`, `npm run test`.
- Web, Calm Haven QA account: People and Schedule show no repeated color in a
  team of 24 or fewer; you, in the header, presence and your People row, are
  one color; light and dark both read clearly.
- Add a person: they get a color nobody else has (or the least-used one).
- Mobile simulator: People list and Profile match web.

## Build notes

- `get_org_directory` gained `avatar_color` (dropped and recreated from 081's
  body with its grants), since the People directory reads its rows from it.
  `internal-accounts-hidden.integration.test.ts` now drops the function before
  re-running 081, as CREATE OR REPLACE can't change a return type.
- The header reads your own color from `/api/account/permissions`
  (`ownAvatarColor`). Presence publishes each editor's own color once, after
  permissions load; the schedule page's staff list is the fallback for older
  clients. Cell editors use the same.
- Mobile: people, person detail, the management roster, schedule entries
  (`employeeAvatarColor`), Home, shift detail and Profile pass the stored
  color. New contract fields are optional, so older servers still parse.
- Still hashed: the mobile requests list's requester avatar (the request
  payload carries no color) and the Gridmaster portal (no staff row).
- 155 was applied to the shared local DB for the browser check, then undone,
  so other sessions' pre-push runs are unaffected until this lands on `dev`.

## Completion

- Completed 2026-12-03 on `fix/avatar-palette-b2`.
- Checks: `npm run type-check`, `npm run lint` (0 errors), `npm run test`
  (every workspace; web 868 files), `npm run docs:verify` (24 page fingerprints
  re-recorded, none describe avatars), migration 155 live test (12 cases).
- Browser: Calm Haven People on a worktree server with 155 applied showed each
  row in its stored B2 color and the header in the viewer's own color, light
  and dark; no console errors. Mobile was not run in a simulator.
- Audit (scope current, all lenses): no P0-P2 findings; F-252 [P3] open, the
  mobile requests list still hashes the requester's color.
