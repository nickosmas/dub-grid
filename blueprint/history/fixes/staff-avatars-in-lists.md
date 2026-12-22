# Staff avatars in every staff list

**Type:** Fix
**Completed:** 2026-12-22

The owner asked for staff avatars everywhere a list of staff shows, on mobile
and web. Each row now leads with the person's face in their stored color.

- **Mobile:** swap and "Offer it to" teammates, request lists, search and
  detail rosters, day overview, team hours, People requests.
- **Web:** swap and cover pickers, open-shift staffing, staff filters, the
  month's day panel, bulk delete review, Auto-build's name lists, publish
  history, People requests, team hours, Needs you, teammates' asks on Home,
  and the shift request board and history.
- **Beyond lists (web):** the schedule's hover card, the "By" column of every
  activity log, who published in Publish History, and the preferences and
  invite popups.
- **Beyond lists (mobile):** the sheet for someone with no staff profile.
- **Shared:** audit rows carry `actorAvatarColor`; the team-hours response carries `employeeAvatarColor`.
- **Left without faces on purpose:** a list of only your own requests, names in
  sentences, printouts, sheets opened from a person's own page, warning rows whose icon
  carries the tone, and the seven-day phone grid, whose name column has no room.
