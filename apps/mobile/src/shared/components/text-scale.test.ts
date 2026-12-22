import { describe, expect, it, vi } from "vitest";
import {
  MAX_FONT_SCALE,
  MAX_FONT_SCALE_COMPACT,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  mobileText,
} from "../theme/tokens";

vi.mock("react-native", async () => {
  const React = await import("react");
  const { createReactNativeModule } = await import("../../test/native");
  return createReactNativeModule(React);
});

const { resolveTextScale, scaleTextStyle } = await import("./text-scale");

// iOS's largest and smallest settings.
const LARGEST = 3.571;
const SMALLEST = 0.823;

describe("resolveTextScale", () => {
  it("follows the setting between the limits", () => {
    expect(resolveTextScale(16, 1)).toBe(1);
    expect(resolveTextScale(16, 1.118)).toBe(1.118);
    expect(resolveTextScale(16, SMALLEST)).toBe(SMALLEST);
  });

  it("stops at its tier's ceiling", () => {
    expect(resolveTextScale(12, LARGEST)).toBe(MAX_FONT_SCALE);
    expect(resolveTextScale(12, LARGEST, { fit: "compact" })).toBe(MAX_FONT_SCALE_COMPACT);
    expect(resolveTextScale(12, LARGEST, { fit: "fixed" })).toBe(1);
    expect(resolveTextScale(12, SMALLEST, { fit: "fixed" })).toBe(1);
  });

  it("honours a tighter requested ceiling, never a looser one", () => {
    expect(resolveTextScale(12, LARGEST, { fit: "compact", requested: 1.1 })).toBe(1.1);
    expect(resolveTextScale(12, LARGEST, { fit: "compact", requested: MAX_FONT_SCALE })).toBe(
      MAX_FONT_SCALE_COMPACT,
    );
  });

  it("never draws any type style outside the size limits its design is within", () => {
    for (const { fontSize } of Object.values(mobileText)) {
      const largest = fontSize * resolveTextScale(fontSize, LARGEST);
      const smallest = fontSize * resolveTextScale(fontSize, SMALLEST);
      expect(largest).toBeLessThanOrEqual(Math.max(MAX_TEXT_SIZE, fontSize) + 1e-9);
      expect(smallest).toBeGreaterThanOrEqual(Math.min(MIN_TEXT_SIZE, fontSize) - 1e-9);
    }
  });

  it("holds a text designed past a limit at its own size", () => {
    expect(resolveTextScale(40, LARGEST)).toBe(1);
    expect(resolveTextScale(9, SMALLEST)).toBe(1);
  });
});

describe("scaleTextStyle", () => {
  it("scales the size, line height and tracking together", () => {
    const style = [{ fontSize: 10, lineHeight: 14 }, [{ fontSize: 16, letterSpacing: -0.5 }]];
    expect(scaleTextStyle(style, LARGEST)).toEqual({
      fontSize: 24,
      lineHeight: 21,
      letterSpacing: -0.75,
    });
  });

  it("leaves the style alone at the default setting", () => {
    expect(scaleTextStyle({ fontSize: 16 }, 1)).toBeNull();
  });

  it("scales the platform's default size, unless the text inherits an outer one", () => {
    expect(scaleTextStyle(undefined, 1.2)?.fontSize).toBeCloseTo(16.8);
    expect(scaleTextStyle({ fontWeight: "700" }, 1.2, { inheritsSize: true })).toBeNull();
  });
});
