# Feature: Administrator, and protections for the team

**From build-plan:** feature 69f

## Goal

The Owner is the proprietor, and customers must never wait for one person. An
Administrator does everything a customer needs without being able to put the
business itself at risk.

## Shipped

- **Administrator**: everything customers need, and the five working roles.
  Owner only: Administrators, Owners, default prices, turning billing off for
  everyone, and exporting every organization at once.
- **One rule**: you can manage anyone below you, never yourself, your equals or
  anyone above you. An Administrator may deactivate another in an emergency;
  only an Owner undoes it.
- **Several working roles per person.**
- **Two-factor for the whole team**, on every deployed version.
- **The activity log can't be rewritten**, by the server included.
- **20 high-impact changes an hour** per person, then refused and reported.
- **Owners are alerted** by email and the bell to every team change.
- Migration 185. Every Gridmaster before it is an Owner.

## Deferred

- Two Administrators together approving what is reserved for an Owner, once
  there are two.
