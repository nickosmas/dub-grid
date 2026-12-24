# 68k. The rest for regular users

Two tours and two lessons, for what someone does with their own shifts and
details.

## Shipped

- **Tour of the Dashboard**, for everyone: the "Your schedule changed" card,
  what waits for an answer, what the hours count, the shift card, open shifts
  and the bell. Managers also see what their team's coverage and hours count.
  A step about something that isn't there now is left out, and someone with
  nothing scheduled is told what else shows there.
- **Tour of your profile**, for everyone: a name change that needs approval, the
  sign-in email, following shifts in a calendar app, and which alerts are
  emailed. It opens each tab as it gets there.
- **How to call off** and **How to answer a teammate**, lessons in the test
  sandbox for people on the schedule.

## Decisions

- The guides say Dashboard, the page's name in the menu. "Home" stays the name
  used in code and planning.
- Learn DubGrid has a tab for every page with a guide. Dashboard is first and
  Profile last, and the dialog opens on the page the person is on.
- Correcting details is part of the profile tour and not a lesson, since the
  sandbox leaves the account alone.

## Engine

- The sandbox's sample schedule holds a teammate's swap waiting for the person,
  on days both have free, since the database refuses a swap onto a day off.
- The dialog's preview and tabs keep their size when the list is taller than a
  phone.
