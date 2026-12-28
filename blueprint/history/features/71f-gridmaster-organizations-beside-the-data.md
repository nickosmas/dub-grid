# 71f. Organizations beside the data

**Type:** Feature
**Completed:** 2026-12-28

71e grouped People by organization, one after another, so reaching the next one
meant a long scroll. The owner chose option 1 of four prototypes and asked for it
wherever organizations' data is viewed.

- `ByOrganization` keeps a searchable list of organizations at the left, "All
  organizations" first, with counts, and the chosen one's data beside it. Under
  1280px it is a menu above the data.
- It is on People, Activity log, Sessions, Support access, Compliance and an
  organization's own page, where switching keeps the open tab. The Organizations
  and Billing tables already are one row per organization, so they stay.
- Switching organization keeps the period, filters and sort, and never shows one
  organization's rows under another's name.
- `GET /api/gridmaster/organizations/counts` counts each list under its own
  filters, checking the permission for that list. The Activity log shows no
  counts while a search or High risk is on, which it can't count.
- People keeps accounts outside the organizations apart (owner, 2026-12-28),
  under Other accounts: Left an organization (one row for each they left, with
  their role and the date), Never joined (with who invited them), Former DubGrid
  team, and Terminated. "All organizations" holds only people in one.
- Compliance no longer stops at 25 events of each kind.
- The Activity log's day counts read past 1,000 events, where the database cuts
  a request off without saying so.
