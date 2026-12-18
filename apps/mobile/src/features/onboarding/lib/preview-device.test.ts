import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

import { getPreviewDevice } from "./preview-device";

describe("getPreviewDevice", () => {
  it("draws an iPhone, with its island hour, on iOS", () => {
    const device = getPreviewDevice("ios");
    expect(device.kind).toBe("iphone");
    expect(device.time).toBe("9:41");
  });

  it("draws an Android phone on Android: tighter corners and its own status bar", () => {
    const android = getPreviewDevice("android");
    const iphone = getPreviewDevice("ios");
    expect(android.kind).toBe("android");
    expect(android.time).not.toBe("9:41");
    expect(android.frameRadius).toBeLessThan(iphone.frameRadius);
    expect(android.screenRadius).toBeLessThan(android.frameRadius);
    expect(android.homeTop).toBeGreaterThan(android.statusBarHeight);
  });

  it("follows the phone it runs on when asked nothing", () => {
    expect(getPreviewDevice().kind).toBe("iphone");
  });
});
