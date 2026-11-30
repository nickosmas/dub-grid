# Fix: the publish and discard summary counts every draft

**Type:** Fix
**Status:** complete
**Finding:** F-171 (P2)

## Problem

Before a publish or discard, `fetchScheduleDraftBreakdown` read every cell in
the period, with every snapshot and segment, and every note, published ones
included, to count a handful of numbers for the audit log. The reads were
unpaged, so past PostgREST's 1,000 rows the count stopped silently, and a
discard of everyone's drafts with no dates read the organization's whole
history. The two reads ran one after the other.

## Fix

- Cells: an inner `drafts:schedule_cell_snapshots!inner(id, snapshot_kind)`
  embed filtered to `draft` keeps the read to cells holding a draft; the
  `snapshots` embed still brings the published side the classification needs.
- Notes: only `draft` and `draft_deleted`.
- Both paged through `fetchAllRows`, in parallel.

Publish still reads before its RPC; the RPC's own rescan is F-147.

## Evidence

`schedule-draft-safety.breakdown.test.ts`: 1,200 notes across two pages are
all counted, and the cell and note reads carry the draft-only filters. The
narrowed cell query, run against local PostgREST, returned exactly the 22
draft cells SQL counts, each with its published snapshot alongside.
