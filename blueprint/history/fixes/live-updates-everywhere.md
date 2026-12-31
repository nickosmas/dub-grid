# Every page follows changes without a reload

**Type:** Fix

An audit of live updates on the web, the phone and Gridmaster (findings F-406 to
F-416). What changed, by finding, is in the ledger. The rules later work keeps:

- A page reads what it shows through a query whose key realtime refreshes, never
  once into its own state.
- A table that announces changes is followed by both apps or named in
  `realtime-coverage.integration.test.ts` with the reason it isn't.
- A form left open takes in a setting someone else changed, so saving it never
  puts an old value back.
- Gridmaster lists refresh each minute; only Owners and Administrators also hear
  changes as they happen.
