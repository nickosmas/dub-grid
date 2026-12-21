import type { MobileSpringConfig } from "../theme/tokens";

/**
 * The share of a release velocity a spring can carry and still glide into
 * place. Moving toward the rest point, a critically damped spring stops short
 * of it as long as the speed is at most its natural frequency times the
 * distance left; any faster and it sails past and comes back. Moving away it
 * keeps the speed, so something let go mid-flick drifts on a little before it
 * returns, as a physical thing would.
 *
 * Hand the result to a spring as its `velocity` (points per second) so a
 * release carries on from the finger instead of stalling and starting again
 * from rest.
 */
export function glideVelocity(
  velocity: number,
  from: number,
  to: number,
  spring: MobileSpringConfig,
): number {
  "worklet";
  const remaining = to - from;
  if (remaining === 0 || Math.sign(velocity) !== Math.sign(remaining)) return velocity;
  const limit = Math.sqrt(spring.stiffness / spring.mass) * Math.abs(remaining);
  return Math.sign(velocity) * Math.min(Math.abs(velocity), limit);
}
