# Feature: Lessons are learned by doing

**From build-plan:** feature 68o

## Goal

A lesson's card led with a Show me button that did the step, so people pressed
it and watched. Clicking the page always worked; nothing invited it. The owner
asked for lessons where people learn by doing (2026-12-25).

## Shipped

- **Show me is gone.** What to do is one line of its own under the
  explanation, darker than it and at its size, below the title in emphasis
  (owner, 2026-12-25). A button whose label depends on what it does is named by the
  label it has at that moment.
- **What a step points at calls for it**: three soft pulses, then rest. None
  with Reduce Motion.
- **People type for themselves** in How to add someone. Next opens once the
  person could be saved.
- **Help for someone stuck**: after 15 seconds on a step, a quiet "Do this step
  for me". Typing restarts the wait.
- **By keyboard too**: focus goes to what the step uses, with the step's words
  as its description. Enter does it; Shift+F10 opens a day's menu.
- **Steps that said to choose something they blocked** can now be used, with
  Next open all along: schedule notes, the dates of a status, and a new
  person's details. Steps that are only read no longer tell anyone to click.
- **Found by doing every step by hand, and fixed**: the swap list could offer a
  shift already in a waiting request until it had loaded, which the server then
  refused; it now waits. A facility with no visible job had no shift to choose
  in the sandbox, since the picker leaves out jobs hidden on the grid. Late in
  the week, How to change someone's day had no day to use by keyboard or help.
  A step pointing further down a panel showed no card, so How to fit more into
  a day stopped at its schedule note; the panel now scrolls to it.
- **One outline, whole**: a swap list's rows follow the list's rounded corners
  when selected, what a lesson points at has no second outline inside the
  first, a hint never opens over the card, and the outline takes in the whole
  foot of the day panel.

## Testing

Unit tests hold every step someone does to having its line, and no explanation
to telling them to click. All 15 lessons were walked in a browser by keyboard.
