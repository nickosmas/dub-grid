import { describe, expect, it } from "vitest";
import { mobileMotionTokens, type MobileSpringConfig } from "./motion";

const dampingRatio = ({ damping, stiffness, mass }: MobileSpringConfig) =>
  damping / (2 * Math.sqrt(stiffness * mass));

/** Peak overshoot of a spring released at rest, as a share of its travel. */
const overshoot = (config: MobileSpringConfig) => {
  const zeta = dampingRatio(config);
  return zeta >= 1 ? 0 : Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
};

describe("mobileMotionTokens.spring", () => {
  // Chrome that oscillates reads as broken: a page turn that sails past its
  // place, a press that wobbles back. Only the confirmation spring may bounce.
  it.each(["press", "snappy", "gentle"] as const)(
    "%s settles without a visible overshoot",
    (name) => {
      const spring = mobileMotionTokens.spring[name];
      expect(dampingRatio(spring)).toBeGreaterThanOrEqual(0.9);
      expect(overshoot(spring)).toBeLessThan(0.002);
    },
  );

  it("keeps bouncy as the one spring that overshoots", () => {
    expect(overshoot(mobileMotionTokens.spring.bouncy)).toBeGreaterThan(0.05);
  });
});
