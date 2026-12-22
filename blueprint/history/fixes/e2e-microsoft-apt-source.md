# Fix: A refused Microsoft package source no longer fails a Playwright shard

**Type:** Fix
**Status:** verified

## Problem

On 21 December 2026 a shard twice failed before any test ran, once on release
#1366 (Firefox) and once on release #1374 (Chromium). `apt-get update` stopped at
`packages.microsoft.com ... 403 Forbidden`, and all three attempts met the same
answer, since the retry only moves away from the Azure Ubuntu mirror.

GitHub's runner image lists that source for its own tools, such as the Azure CLI.
Playwright's packages all come from Ubuntu.

## Change

The install step removes any apt source naming `packages.microsoft.com` before
its first attempt.

## Checked

The install step on this change's own pull request, whose log no longer reads
from `packages.microsoft.com`.
