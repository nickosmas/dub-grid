# Show on grid marks a first publication as New

**Type:** Fix
**Status:** complete

## The problem

Publish History's **Show on grid** loads its publish from
`/api/schedule/publish-history`. That route never set `isNewAddition`, so the
grid read every `new` change in a period's first publication as an addition and
put a New chip on every cell. The banner's route
(`/api/schedule/publish-history/recent`) already told the two apart.

## The fix

- The flagging moved out of the recent route into
  `app/api/schedule/publish-history/_lib/new-additions.ts`
  (`withNewAdditionFlags`). Both routes run it before withholding change
  details, so a first publication never reads New, whichever list it came from.
- Show on grid turns Highlight changes on only when the publish marks something
  (`publishMarksAnything`). For a first publication it moves to the period
  without an overlay that would mark nothing and have no off switch.

## Verify

- `route.test.ts` for the publish-history route: a first publication's `new`
  change has `isNewAddition: false`; one on a date an older publish covered has
  `true`.
- `publish-notice.test.ts`: `publishMarksAnything` is false for a first
  publication alone, true with an addition, an edit or a note.
