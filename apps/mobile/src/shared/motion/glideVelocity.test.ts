import { describe, expect, it } from "vitest";
import { mobileMotion } from "../theme/tokens";
import { glideVelocity } from "./glideVelocity";

describe("glideVelocity", () => {
  const spring = mobileMotion.spring.snappy;
  const natural = Math.sqrt(spring.stiffness / spring.mass);

  it("keeps a speed slow enough to glide into place", () => {
    expect(glideVelocity(-200, -150, -300, spring)).toBe(-200);
  });

  it("slows a speed that would carry it past its place", () => {
    expect(glideVelocity(-4000, -250, -300, spring)).toBeCloseTo(-natural * 50);
  });

  it("keeps a speed moving away from the rest point", () => {
    expect(glideVelocity(900, 40, 0, spring)).toBe(900);
    expect(glideVelocity(-900, -40, 0, spring)).toBe(-900);
  });

  it("passes a speed through at the rest point, where it can only move away", () => {
    expect(glideVelocity(600, 0, 0, spring)).toBe(600);
  });
});
