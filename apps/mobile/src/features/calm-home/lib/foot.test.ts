import { describe, expect, it } from "vitest";
import { bottomRowOf, liftedFrame } from "./foot";
import { SCENE_HEIGHT, SCENE_WIDTH } from "./scene";

describe("liftedFrame", () => {
  it("ends the picture above the foot and runs its ground on to the bottom", () => {
    const frame = liftedFrame({ width: 402, height: 874 }, 700);
    expect(frame.pictureHeight).toBe(700);
    expect(frame.groundHeight).toBe(174);
    // Drawn as wide as the picture slices to, centred.
    expect(frame.width).toBeCloseTo(402);
    expect(frame.left).toBeCloseTo(0);
  });

  it("matches a picture that slices wider than the screen", () => {
    const frame = liftedFrame({ width: 300, height: 900 }, 844);
    expect(frame.width).toBeCloseTo(SCENE_WIDTH);
    expect(frame.left).toBeCloseTo((300 - SCENE_WIDTH) / 2);
  });
});

describe("bottomRowOf", () => {
  it("keeps only the picture's last row", () => {
    const markup = `<svg viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}"><rect/></svg>`;
    expect(bottomRowOf(markup)).toBe(
      `<svg viewBox="0 ${SCENE_HEIGHT - 1} ${SCENE_WIDTH} 1"><rect/></svg>`,
    );
  });
});
