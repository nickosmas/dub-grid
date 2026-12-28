# 71e. Gridmaster by organization

**Type:** Feature
**Completed:** 2026-12-28

Gridmaster showed people and activity as one long list, and a person's page had
buttons such as Mark away without saying which organization they changed.

- A person's page names the organization on every staff record, schedule, dialog
  and message ("Mark Ada Lovelace away at Calm Haven?"), and says that nothing
  changes at their others. It opens on the organization it was reached from.
  View app asks which one when there are several.
- People is grouped by organization, one row per membership with the role held
  there; anyone in none comes last. People, Activity log, Sessions and Support
  access can be narrowed to one organization, kept in the address.
- Compliance events, high-risk changes on Home and a person's notifications say
  or filter by organization.
- A person's schedule is a month grid, unpublished changes dashed. An
  organization's Schedule tab is two weeks of people by day, by schedule area.
- `GET /api/gridmaster/organizations/names` returns names only, so Security can
  pick an organization without the rest of its details. The two support access
  lists filter on the server.
- A date with no time no longer reads a day early in US time zones.
