# Fix: search requests on web and mobile

**Type:** Fix
**Status:** verified

## Problem

Requests could be searched only on the phone's See all pages. The web had no
search at all, and neither app could search decided requests, which load 25 at
a time.

## Change

- One search, by the people on a request, on either side. Every word typed must
  be in one person's name, in any order (`requestSearchWords` and
  `filterRequests` in `@dubgrid/domain`).
- Active requests are already loaded, so they are filtered as you type. Decided
  ones are searched by the server (`whereRequestPersonMatches` in
  `@dubgrid/data-access`), which filters in the join to employees. It needs no
  migration, and staff still search only their own requests.
- **Web:** Search people sits at the top of the panel and carries from Requests
  to a See all to History. History's outcome and month counts follow it.
- **Mobile:** Requests searches every section and past requests together. Past
  requests has its own search. A request opened from a search passes the search
  on, so its page finds it however old it is.
- `search` is optional in the mobile API, so installed builds keep working.
- History rows on the web wrap at phone width instead of running under their
  arrow and off the edge.
- A request's page and the open iPhone Duo's right pane say where it stands
  once, in the banner, with no "Pending approval" line above it. Reject and
  Approve, and Claim on an open shift, stay at the very bottom while the rest
  scrolls (owner, 2026-12-21).
