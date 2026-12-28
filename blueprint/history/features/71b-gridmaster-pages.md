# Feature: Gridmaster's other pages

**From build-plan:** feature 71b

## Goal

71a made Home, Organizations and People a console. Every other page still read
as a stack of cards, so the figures and the lists on them were hard to compare.

## Shipped

- **Billing** lists its accounts in one table with All, Needs attention, Paying
  and On trial, and keeps every problem an organization has. Paying means it has
  a Stripe subscription. History charts revenue and seats above their table.
- **Sessions, Support access and Compliance** open with key figures where they
  have them, then tables. Selecting a session or a visit opens everything
  recorded about it, the address, browser and record ids included.
- **Features and jobs** are two tables: what each switch stops, and whether it is
  on.
- **Team** is a table with each person's role, status and last sign-in.
- **An organization** uses the page's width: facts beside setup, and its staff,
  accounts and invitations as tables that sort and search.
- **A person** shows the account beside their organizations.

No endpoint, permission or migration changed.
