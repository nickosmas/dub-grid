# Open pages follow an outage without a refresh

**Completed:** 2026-12-30

A page left open kept saying a feature was unavailable after it came back, and
kept offering one that had just been turned off, until the person left the tab
and returned. The phone app's full screen checked once a minute.

- Migration 217 adds one private live topic, `everyone`, that anyone signed in
  may hear. It says only that the switches or the messages changed, never which
  switch or what a message says. Only the server can send on it.
- The server announces a change itself once its cached switches are cleared. A
  database trigger would have told pages before that, and they would have read
  the old answer back.
- Each open page reads again 1 to 4 seconds later, each at its own moment, so
  everyone doesn't ask at once. The strip, the disabled controls and Reports all
  read the same answer. A visible page also checks every 5 minutes, and after a
  dropped connection, in case it heard nothing.
- DubGrid's messages appear and go the same way.
- In the phone app, turning it off covers an open app, and turning it back on
  uncovers it.
