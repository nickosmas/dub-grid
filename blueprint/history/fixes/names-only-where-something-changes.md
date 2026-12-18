# Fix: Names on the grid only where something changes

**Type:** Fix
**Status:** complete
**Branch:** `fix/retire-authors-toggle`

### The problem

The Schedule shows who did what in four places, under three different rules:

| Where                                        | Whose name                                  | When                                                      |
| -------------------------------------------- | ------------------------------------------- | --------------------------------------------------------- |
| **Authors** in More tools (editors, desktop) | Last editor of every filled cell, as a pill | Only while toggled; resets on reload                      |
| Draft cells                                  | Last editor, as the same pill               | Only while 2+ editors are online (`editor-visibility.ts`) |
| Highlight changes hover card                 | Publisher or approver                       | Always on a changed cell                                  |
| Shift panel                                  | Added by / Last changed by                  | Only while Authors is on or 2+ editors are online         |

Three questions sit behind these, and only one is served well:

1. **"Whose unpublished edit is this?"** matters before you publish someone
   else's work. The draft pill depends on presence: a colleague who drafted
   yesterday and logged off leaves no name unless you find Authors in Tools.
2. **"Who changed this published shift?"** is answered by Highlight changes'
   hover card. The banner over it says when, not who.
3. **"Who last touched this cell, ever?"** is history. The Authors toggle paints
   it on every cell, where it competes with note dots, and on a published cell
   it names the drafter, not the publisher the hover card names. The panel and
   the Activity log answer it on demand.

### The fix

A name appears on the grid only where something is changing; an unchanged shift
never carries one (owner, 2026-12-14).

- **Remove Authors** from More tools, with its `showAudit` state and props
  (`Toolbar`, `SchedulePageClient`, `ScheduleGrid`, `schedule-grid/model.ts`).
- **A draft cell names its author whenever it's someone other than the
  viewer**, online or not. The viewer's own drafts carry no name (the dashed
  outline already says draft). `resolveGridAuditLabel` returns null for the
  viewer and drops the publish-change fallback, which only fed the toggle.
  `editor-visibility.ts` and its test go: nothing else reads them.
- **Highlight changes keeps "who" after a publish.** The hover card is
  unchanged. The in-window publish banner adds "by <name>" when it describes
  one publish (or, for staff, the publish of their own shifts). The server
  already nulls `publishedBy` where Settings > Display hides the publisher, so
  no name shows then.
- **The shift panel always shows Added by / Last changed by to editors**, with
  no toggle or presence gate.
- Docs: `schedule-grid.mdx` and `schedule-tools.mdx` drop Authors and say where
  names show; the accuracy manifest claim follows and its fingerprints are
  re-recorded. The overview gains the dated rule.

Must not break: the publish dialog's list of who left drafts; the hover card's
"Published/Approved ... by ..."; Settings > Display hiding the publisher from
staff; the grid's per-cell memo (`readSectionCell`).

### Build steps

- [x] **1. Retire the toggle; name other people's drafts.** Remove Authors and
      `showAudit` end to end; `resolveGridAuditLabel` returns null for the viewer;
      the grid shows the pill only on draft cells; author names load whenever a
      draft has an author; the panel's audit line no longer needs the toggle.
      Update `grid-audit-label`, `ScheduleGrid` and `Toolbar` tests; delete
      `editor-visibility.ts` and its test.
      _Done when:_ type-check passes, the updated tests pass, and no
      `showAudit` / `onAuditToggle` / `shouldRenderScheduleAuthorNames` remains.
- [x] **2. The publish banner names its publisher.** "Published 2 hours ago by
      Maria Lopez" when the banner covers one publish, "by you" for your own, and
      no name when it's hidden or several publishes are counted.
      _Done when:_ a unit test covers the label rules and the banner renders it.
- [x] **3. Docs and overview.** Update both docs pages, the manifest claim and
      fingerprints, and add the product rule.
      _Done when:_ `npm run docs:check` passes.

### Verify (plan)

- As an editor with another person's unpublished draft (they're offline): the
  draft cell shows their name; your own drafts show none.
- More tools has no Authors item.
- Open a published, unchanged cell's panel: "Added by ..." shows without any
  toggle; the grid shows no name on it.
- After a publish, the banner reads "Published ... by <name>".
- `npm run type-check`, `npm run test:web`, `npm run lint`, `npm run docs:check`.

## Verified

- Web, local server from the worktree, as the seeded QA super admin with one
  editor online: More tools lists Print, Export CSV, Publish History, Bulk
  Delete, Fill from Recurring Schedules and Import Previous Schedule, and no
  Authors. In Nov 1 - 14, a draft whose author was set to qa-admin read
  "Q. Admin" at its foot while the QA account's own drafts on the other days
  carried no name (the author was restored afterwards). Opening a published,
  unchanged shift showed "Created by you Dec 3, 2026 at 10:31 AM" in the
  panel with no toggle.
- The banner's publisher name is covered by `publish-banner-headline.test.ts`
  (one publish, "by you", several publishes, staff's own, hidden, unloaded);
  no publish was made locally to see it on screen.
- `tsc`, lint, `grid-audit-label`, `Toolbar`, `ScheduleGrid` and
  `ShiftEditPanel` tests pass; `docs:check` passes after re-recording
  fingerprints.
