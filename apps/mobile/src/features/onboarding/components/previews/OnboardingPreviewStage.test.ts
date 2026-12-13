import { describe, expect, it } from "vitest";
import { PREVIEW_STAGE_SCALE, SHADOW_BLEED, getPreviewStageScale } from "./OnboardingPreviewStage";

describe("getPreviewStageScale", () => {
  it("sets the cards back to 90% while they and their shadow fit", () => {
    expect(PREVIEW_STAGE_SCALE).toBe(0.9);
    expect(getPreviewStageScale(600, 300)).toBe(0.9);
    expect(getPreviewStageScale(270 + SHADOW_BLEED, 300)).toBeCloseTo(0.9);
  });

  it("shrinks just enough for the card and its shadow on a short slide", () => {
    expect(getPreviewStageScale(300, 400)).toBeCloseTo((300 - SHADOW_BLEED) / 400);
  });

  it("never shrinks further on a guess", () => {
    expect(getPreviewStageScale(null, 300)).toBe(0.9);
    expect(getPreviewStageScale(400, null)).toBe(0.9);
    expect(getPreviewStageScale(400, 0)).toBe(0.9);
  });

  it("never goes negative when the slide is shorter than the bleed", () => {
    expect(getPreviewStageScale(20, 300)).toBe(0);
  });
});
