# Fix: a request card's status in its top right corner

**Type:** Fix
**Shipped:** 2026-12-21

## Problem

On the phone's Requests page, "Pending approval" sat beside the sentence saying
what was asked, so "Nic Kosmas asked to call off this shift" wrapped onto three
lines in half the card.

## What shipped

- The status sits in the card's top right corner, on the name's line. What they
  asked runs under it at the card's width.
- A name too long to share the line sends the status to a line of its own above.
- Screen readers hear the sentence whole, then the status.
