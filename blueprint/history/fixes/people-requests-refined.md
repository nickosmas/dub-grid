# Fix: Account requests read and answer like shift requests

**Type:** Fix
**Status:** Complete (2026-12-30)

## Problem

Name changes and account deletions had an older design than shift requests. The
web list had no faces and no history of who answered. Nothing outside the People
page said one was waiting. The app listed them inside People with no past ones.
It also approved a deletion without the identity check the server asks for, so
the approval failed.

## Change

- `@dubgrid/domain` `people-requests.ts` words every request, answer and step for
  both apps, and says who can answer one.
- Web: Waiting and History on People > Account requests, the same rows as shift requests,
  the consequence of a deletion before it is approved, and a receipt for a past
  one. Requests also show in Needs you on Home. A person's page has a card for
  one waiting on the viewer, and its Requests tab lists what waits, whatever the
  period, above the past ones in it.
- App: an Account requests card at the top of People, an Account requests page, and Past
  requests behind the pill at the foot. A request opens as a sheet whose second
  step takes the answer. A person's page has a row for one waiting on the viewer.
- Approving a deletion in the app confirms the viewer's identity first.
- An alert about a request opens that request on both, and pushes to those who
  can answer it. Someone whose deletion is declined is told.

## Design

"People requests" canvas: https://claude.ai/artifact/Kcfh66ULYyBXDuZ3LW9oZU
