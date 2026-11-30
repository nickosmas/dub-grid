# Fix: a burst of schedule changes refetches on phones at most every 1.5s

**Type:** Fix
**Status:** complete
**Finding:** F-150 (P2)

## Problem

The app's realtime flusher collected changes for a fixed 150ms and then
refetched, so a long burst (an Auto-build Apply, a publish across a period)
refetched schedule, requests and dashboard about every 150ms on every phone
watching, at a cost to battery and server. The finding's other points had
already been fixed on dev: draft topics only for editors (140), one
invalidation per flush, and no `audit_log` subscription.

## Fix

`createDebouncedTableFlusher` (realtime-core) takes an optional `maxWaitMs`.
With it, each event pushes the flush back by the delay, never past the
maximum after the burst's first event. `subscribeOrgScopedRealtime` passes it
through, and the app uses 150ms with a 1.5s maximum. Web keeps the fixed
window.

## Evidence

Flusher tests: a burst of events 100ms apart flushes once, 150ms after the
last; a 3s burst flushes twice; nothing flushes after dispose. Realtime-core
22 passed; the app's shared suite 784 passed.
