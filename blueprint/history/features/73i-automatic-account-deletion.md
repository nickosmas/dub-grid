# 73i. Automatic account deletion

Shipped 2026-12-29. No migration.

- `/api/cron/delete-unused-accounts` runs daily and deletes accounts nobody can use
  once they are due, up to 20 a day, the longest due first. Each is checked again
  right before it goes, and its record is saved first, as when deleted by hand.
- It never deletes a terminated account, or one whose person has an open data
  request, since the copy would go with it.
- It starts off. `startsOff` switches read as off with no row and when the switches
  can't be read (`isSwitchedOn`), the reverse of every other switch.
- Turning it on needs `people.delete` (an Owner or Administrator) and fresh proof.
  Turning it off needs neither, so Engineering can stop it at once.
- People > Other accounts says whether accounts are deleted automatically.
- A job added after run recording began has `since`, so it isn't reported as missed
  before its first run.
