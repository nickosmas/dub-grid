# Feature: Gridmaster's shell, Home and lists

**From build-plan:** feature 71a

## Goal

The Gridmaster portal read as a stack of cards. It should read as a console:
figures first, then clear tables, with every page one click away.

## Shipped

- **A side menu** replaces the top bar. It collapses to icons, and each browser
  remembers that. Search, alerts, the theme and the account menu are in it. On a
  phone it opens from a Menu button.
- **Every role has the menu and a Home**, holding only what their job needs. A
  role with one job used to get one page and no menu.
- **Home is a dashboard**: key figures, what needs attention and whose job it is,
  revenue and activity by day, open support sessions, lowest health, busiest
  organizations and service health. Every figure the Numbers tab had is under All
  figures.
- **Organizations and People are tables** that sort, search and filter, with a
  view for each common question (At risk, Setup not finished, Never signed in).
- **Security is four pages**: Activity log, Sessions, Support access and
  Compliance.
- **Every page has an address** (`portal-address.ts`), so a refresh stays, Back
  works and a link can be sent. An address a role can't open says so.

No endpoint, permission or migration changed: each page asks only for what the
role could already read.
