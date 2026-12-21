# Fix: the Schedule's channels stay joined when the organization changes

**Type:** Fix
**Status:** complete
**Finding:** F-170

## Problem

- The Schedule page's realtime effects (the shared presence and publish
  channel, and the editors' drafts channel) depended on the whole `org`
  object. A settings save or a billing sync replaces that object, so both
  channels left and rejoined: presence flickered and a `draft_changed` sent
  during the rejoin was lost, since a refetch follows only an error.
- `useShiftRequests` ticked `now` every 30 seconds whenever a same-day
  request was waiting, re-rendering the whole Schedule page each time even
  when no request had dropped out.

## Fix

- Both effects key on `org.id` (`realtimeOrgId`), the only part of `org`
  they read.
- The tick keeps the previous `now` unless the active set changes. Time only
  removes requests from it, so equal counts mean the same set.

## Done when

- A change to the organization row no longer re-runs either channel effect.
- A tick that drops nothing renders nothing; one that drops a request does
  (`useShiftRequests.test.tsx`, which fails on the old hook).
