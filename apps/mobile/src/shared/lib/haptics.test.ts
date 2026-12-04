import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "ios" as "ios" | "android" | "web" }));
const haptics = vi.hoisted(() => ({
  selectionAsync: vi.fn(async () => {}),
  impactAsync: vi.fn(async () => {}),
  notificationAsync: vi.fn(async () => {}),
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-haptics", () => ({
  ...haptics,
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));

import { hapticSelection, hapticWhereControlIsSilent } from "./haptics";

describe("hapticWhereControlIsSilent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stays quiet on iOS, where the native control plays its own", () => {
    platform.OS = "ios";
    hapticWhereControlIsSilent("selection");
    hapticWhereControlIsSilent("light");
    expect(haptics.selectionAsync).not.toHaveBeenCalled();
    expect(haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("plays the asked-for haptic on Android", () => {
    platform.OS = "android";
    hapticWhereControlIsSilent("selection");
    hapticWhereControlIsSilent("light");
    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(haptics.impactAsync).toHaveBeenCalledWith("light");
  });
});

describe("hapticSelection", () => {
  it("does nothing on web", () => {
    vi.clearAllMocks();
    platform.OS = "web";
    hapticSelection();
    expect(haptics.selectionAsync).not.toHaveBeenCalled();
  });
});
