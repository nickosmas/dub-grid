export const SYNODIC: number;
/** The moon's age when none is given: full. */
export const FULL: number;
/** Days since the last new moon, from 0 up to a synodic month. */
export function moonAge(at: Date): number;
/** How much of the disc is lit, 0 at new and 1 at full. */
export function moonLit(age: number): number;
/** False within about a day of new, when no moon is drawn. */
export function moonShows(age: number): boolean;
/** The lit part of a moon of radius `r` centered on 0 0, lit on the right while it waxes. */
export function moonPath(age: number, r: number): string;
