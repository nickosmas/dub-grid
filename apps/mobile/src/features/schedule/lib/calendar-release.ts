const FLICK_VELOCITY = 600;
/** How far ahead, in seconds, a slower finger is read when it lifts. */
const PROJECTION_S = 0.15;

/**
 * Where the month goes when the finger lifts: a flick decides, or else the end
 * nearer to where the finger was heading, so a pull still moving never springs
 * back against it. `velocity` is the finger's speed in the month's own 0 to 1
 * progress per second, for the spring to carry on from.
 */
export function getCalendarRelease(
  progress: number,
  velocityY: number,
  dragRange: number,
): { shouldOpen: boolean; velocity: number } {
  "worklet";
  const velocity = velocityY / dragRange;
  if (Math.abs(velocityY) > FLICK_VELOCITY) return { shouldOpen: velocityY > 0, velocity };
  return { shouldOpen: progress + velocity * PROJECTION_S > 0.5, velocity };
}
