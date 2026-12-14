// The moon as it is on a given day: a mean synodic month counted from a known
// new moon, accurate to well under a day, which is all a picture needs.
export const SYNODIC = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const DAY = 86_400_000;

/** Days since the last new moon, from 0 up to a synodic month. */
export const moonAge = (at) => {
  const d = (at.getTime() - NEW_MOON) / DAY;
  return ((d % SYNODIC) + SYNODIC) % SYNODIC;
};

/** How much of the disc is lit, 0 at new and 1 at full. */
export const moonLit = (age) => (1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2;

/** Within about a day of new the moon is lost in the sun's glare, so none is drawn. */
export const moonShows = (age) => age >= 1 && age <= SYNODIC - 1;

const f1 = (v) => Math.round(v * 10) / 10;

/**
 * The lit part of a moon of radius `r` centered on 0 0, as a path, as seen
 * from the Northern Hemisphere: lit on the right while it waxes, on the left
 * as it wanes.
 */
export const moonPath = (age, r) => {
  const waxing = age < SYNODIC / 2,
    f = Math.cos((2 * Math.PI * age) / SYNODIC),
    rx = f1(Math.abs(f) * r),
    out = waxing ? 1 : 0,
    // The terminator bulges toward the lit side while a crescent, away from it past a half.
    term = f > 0 === waxing ? 0 : 1;
  return `M0 ${-r}A${r} ${r} 0 0 ${out} 0 ${r}A${rx} ${r} 0 0 ${term} 0 ${-r}Z`;
};

/** The moon tonight when none is given: full. */
export const FULL = SYNODIC / 2;
