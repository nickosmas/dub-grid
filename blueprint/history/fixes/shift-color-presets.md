# Shift, job and absence colors are 30 that never look alike

**Type:** Fix

Settings offered 40 preset colors, and several were all but the same, more so in
the dark theme. The owner wanted them unique, still soft, and in two groups, with
no custom color, since one would not fit the curated set (owner, 2027-01-01).

- **Presets:** 18 Standard and 12 Lighter. The closest two are about six times
  further apart than before, in light and dark.
- **Dark theme:** a color keeps its hue and its lightness is spread out, on the
  web and the phone. Schedule note dots keep the old dimming.
- **Picker:** larger swatches, marked with the code of what already uses each
  color. Absences, shifts, general jobs and a job's own shift colors share it.
- **Saving:** the server turns any other color into the closest preset and works
  out its text color itself.
- **Saved colors:** migration 220 moves each to its closest preset, one
  organization at a time. Two colors an organization told apart stay two.
- **Gridmaster setup wizard:** its job color field is gone. It was never saved.

Design: https://claude.ai/artifact/NWQpLi5LWNpMFjbEgaYm8W
