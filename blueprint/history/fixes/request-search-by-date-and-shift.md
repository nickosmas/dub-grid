# Fix: request search that finds what people look for

**Type:** Fix
**Status:** verified

## Problem

Search found requests by a person's name only. Someone answering requests looks
for a day ("who's off Christmas Eve"), a kind or a shift at least as often, and
a misspelled name was a dead end. A page with two requests carried the same
search and counts as one with sixty.

## Change

- One search reads names, dates, holidays, kinds, outcomes, shifts, jobs, areas
  and absences, alone or together ("diane swap dec 24"). A word that could be
  two things finds both: "Mar" is Maria and March. `parseRequestSearch` in
  `@dubgrid/domain` reads it for the web, the phone and the server alike, so
  they can't disagree; `@dubgrid/data-access` turns it into the past requests
  query. Scope is unchanged: staff still search only their own.
- Before anything is typed, it suggests days, kinds and people that would find
  something. A name that finds nothing offers the one it may have meant.
- Results are two lists, Waiting and Past, one row a request. Past counts "25+" on the phone until every match has loaded.
- **Few and many.** Up to four requests in all show whole, with no search or
  counts; the fifth starts the many view (`hasManyRequests`, shared by both
  apps). On the web a long History offers the search too. Once there, the
  field stays, so answering requests never takes it away.
- **Phone, many:** a tile for each section with its count, the three soonest
  waiting on the reader, and Past requests. Long lists are plain rows on the
  page (`RequestListRow`), with no cards and no buttons. The page starts over
  when its search field arrives: iOS otherwise leaves the large title
  collapsed.
- **Phone, one request:** a row opens a card at the foot (`RequestSheet`) that
  pulls up into everyone else working that day while its answers stay put.
  On iOS it is a sheet of its own (`RevealSheet.ios.tsx`): SwiftUI pins the
  footer, since a footer React Native lays out drops off screen for a moment
  when the sheet grows on a tap. Android grows the list inside the sheet and
  opens on a tap only.
- **Sections:** long lists group into Today, Tomorrow, Later this week and on
  (past ones into Today, Yesterday, Last week and months) under gray bands,
  replacing a heading a day on both apps and a heading a month in the web's
  History. The phone's rows carry their date at the right. Its past requests
  now come in the order they were answered, as the web's do, not the order
  they were made.
- The Duo's search field gained `setText` and `onFocusChange` in its native
  module, so suggestions there need a new build.

Design: [Requests canvas](https://claude.ai/artifact/UuQp1vaXSfLRK31vTCXxig).
