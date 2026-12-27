# Fix: the first run's slides are checked against the app

**Type:** Fix
**Status:** Complete

## Problem

The picture refresh helper retook the landing page, Learn DubGrid and Help
pictures, but not the app's first run slides (owner, 2026-12-26). The slides
draw the app's real cards, so most changes reach them by themselves, but where
the cards stand is written by hand and could fall behind.

## Change

- `npm run onboarding:pictures` draws each slide and the app's real page with
  the same sample data, on a phone and the open iPhone Duo, light and dark, and
  compares every word and symbol by place, size and color. It is part of
  `npm run pictures`, and Mobile Verify runs it on every pull request.
- What it found, fixed: Drop shift and Swap on a shift already on duty, which
  the app doesn't offer; no progress bar on the shift page; "Working with you"
  in another order and, on the open Duo's Home, another ink; and the Duo's
  Requests search, answers and Past requests out of place. The Duo's Requests
  slide now shows one waiting request, since Past requests floats over a second.
