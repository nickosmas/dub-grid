# Success is announced only after the save

**Type:** Fix

Left out of the search for false messages (owner, 2026-12-28), then asked for.

- Pasting an entry, staffing an open shift, applying a staffing suggestion and
  undoing one said they had worked before the save finished. They wait now.
- A suggestion whose save failed stayed listed as applied, and an Undo that
  failed lost its entry. Both now show what is really on the schedule.
- After a single save or delete failed, the grid kept showing the change. It
  goes back to the saved schedule.
- Resending a staff invitation from the phone, and Import Previous Schedule,
  are in the activity log. An import is one entry: the days it filled, the days
  it copied and how many shifts it added.
