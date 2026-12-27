import { smoothCurve } from "@dubgrid/design-tokens";
import { toHex, toLab, type Lab } from "./oklab";

// Large washes change at one steady pace from end to end (owner, 2026-12-26: "smooth
// and gradual from start to end"), measured by how far apart the eye finds two colors.

export type Wash = { colors: readonly string[]; locations: readonly number[] };

/** How far along its colors a wash has turned, at a share of its length. */
export type Turn = readonly [at: number, share: number];

/** The colors along the path, through each turn, with no corner between them. */
export function steadyWash(colorAt: (share: number) => Lab, turns: readonly Turn[]): Wash {
  const fade = smoothCurve(turns.map(([at, share]) => ({ at, value: [share] })));
  const locations = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
  return { colors: locations.map((at) => toHex(colorAt(softened(fade, at)))), locations };
}

/** The fastest a wash changes over a fortieth of its length, against its average. */
export function fastestPace({ colors }: Wash): number {
  const labs = colors.map(toLab);
  const paces = labs.slice(2).map((lab, i) => Math.hypot(...lab.map((v, k) => v - labs[i]![k]!)));
  return Math.max(...paces) / (paces.reduce((sum, pace) => sum + pace, 0) / paces.length);
}

const SAMPLES = 80;
type Point = { readonly at: number; readonly value: readonly number[] };

function between(points: readonly Point[], at: number): number[] {
  const next = Math.max(
    1,
    points.findIndex((point) => point.at >= at),
  );
  const [from, to] = [points[next - 1]!, points[next]!];
  const t = to.at > from.at ? (at - from.at) / (to.at - from.at) : 1;
  return from.value.map((v, i) => v + (to.value[i]! - v) * t);
}

/** The day's colors as one curve, from 0 to 1 by how far apart the eye finds them. */
export function colorPath(colors: readonly string[]): (share: number) => Lab {
  const labs = colors.map(toLab);
  const far = [0];
  labs.slice(1).forEach((lab, i) => {
    far.push(far[i]! + Math.hypot(...lab.map((v, k) => v - labs[i]![k]!)));
  });
  const path = smoothCurve(labs.map((value, i) => ({ at: far[i]! / far[far.length - 1]!, value })));
  return (share) => between(path, share) as Lab;
}

/** How far along the path the color is first this light. */
export function firstAsLight(colorAt: (share: number) => Lab, luminance: number): number {
  let share = 0;
  while (share < 1 && luminanceOf(toHex(colorAt(share))) < luminance) share += 0.005;
  return Math.min(1, share);
}

function luminanceOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** The fade at a point, averaged with as much on either side, so its speed never jumps. */
function softened(fade: readonly Point[], at: number): number {
  let [sum, weight] = [0, 0];
  for (let k = -8; k <= 8; k++) {
    const near = at + k * 0.005;
    if (Math.abs(k) * 0.005 > Math.min(at, 1 - at) + 1e-9) continue;
    const w = Math.exp(-0.5 * (k / 4) ** 2);
    sum += w * between(fade, near)[0]!;
    weight += w;
  }
  return sum / weight;
}
