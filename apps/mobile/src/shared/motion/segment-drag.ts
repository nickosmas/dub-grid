/** Where the thumb rests on a segment, measured from its first resting place. */
export type SegmentStop = { x: number; width: number };

/** px/s: a flick this quick moves on to the next segment before the halfway point. */
const FLICK_VELOCITY = 400;

// Worklets aren't hoisted: each one is defined above the ones that call it.

/** The thumb's width between two segments, which need not be equally wide. */
export function thumbWidthAt(stops: readonly SegmentStop[], x: number): number {
  "worklet";
  for (let i = 1; i < stops.length; i += 1) {
    const from = stops[i - 1];
    const to = stops[i];
    if (x > to.x) continue;
    const progress = Math.max(0, (x - from.x) / (to.x - from.x));
    return from.width + (to.width - from.width) * progress;
  }
  return stops[stops.length - 1].width;
}

/** The stop whose middle is nearest the middle of a thumb at `x`. */
export function nearestStop(stops: readonly SegmentStop[], x: number): number {
  "worklet";
  const middle = x + thumbWidthAt(stops, x) / 2;
  let nearest = 0;
  for (let i = 1; i < stops.length; i += 1) {
    const away = Math.abs(stops[i].x + stops[i].width / 2 - middle);
    const best = Math.abs(stops[nearest].x + stops[nearest].width / 2 - middle);
    if (away < best) nearest = i;
  }
  return nearest;
}

/** Keeps a dragged thumb on the track. */
export function clampToStops(stops: readonly SegmentStop[], x: number): number {
  "worklet";
  return Math.min(stops[stops.length - 1].x, Math.max(stops[0].x, x));
}

/** Where a released thumb goes: the way it was flicked, or else the nearer stop. */
export function releaseStop(stops: readonly SegmentStop[], x: number, velocity: number): number {
  "worklet";
  if (velocity > FLICK_VELOCITY) {
    const next = stops.findIndex((stop) => stop.x >= x);
    return next === -1 ? stops.length - 1 : next;
  }
  if (velocity < -FLICK_VELOCITY) {
    for (let i = stops.length - 1; i >= 0; i -= 1) if (stops[i].x <= x) return i;
    return 0;
  }
  return nearestStop(stops, x);
}
