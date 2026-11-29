# Fix: id arrays stay inside their organization

**Type:** Fix
**Status:** complete
**Finding:** F-222 (P2)
**Migration:** 146

## Problem

Arrays can't carry a foreign key, so migration 124's composite keys left the
id arrays on `jobs`, `organization_roles` and `certifications` unchecked, and
an Admin can write `jobs` through PostgREST. A job, role or certification
could name another organization's focus area, department, shift, role or
certification.

## Fix

Migration 146 adds `refuse_foreign_org_ids` and a BEFORE INSERT OR UPDATE
trigger on each table for its arrays. A write that adds an id the row's
organization doesn't own is refused (23503). Only added ids are checked, so a
row already holding a foreign id saves other edits; archived targets count.

Production, checked read-only with the owner's approval on 2026-11-28, holds
no cross-organization or dangling id in any of the eight columns.

## Evidence

`migration-146-id-arrays-stay-in-their-organization.integration.test.ts`:
each job array refuses a foreign id, own ids save, roles and certifications
refuse a foreign department or certification, and a legacy row with a foreign
id still saves.
