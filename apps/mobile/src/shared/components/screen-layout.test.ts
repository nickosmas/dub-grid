import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getFooterBottomPadding,
  getScreenBottomPadding,
  getFootPillInset,
  getScreenGutter,
  getScreenSidePadding,
  getSideColumnTopOffset,
  hasSideColumn,
} from "./screen-layout";

// Read at call time by `getScreenBottomPadding`, so flipping this between tests
// is enough — no re-import needed.
const platform: { OS: "ios" | "android" } = { OS: "ios" };
const screen = { width: 402, height: 874 };

vi.mock("react-native", () => ({
  Dimensions: { get: () => screen },
  get Platform() {
    return platform;
  },
}));

beforeEach(() => {
  platform.OS = "ios";
});

describe("getScreenBottomPadding", () => {
  it("adds the safe area to each mode's padding", () => {
    expect(getScreenBottomPadding("tabbed", 14)).toBe(86);
    expect(getScreenBottomPadding("stack", 14)).toBe(38);
    expect(getScreenBottomPadding("modal", 14)).toBe(30);
  });

  it("ignores a negative safe area", () => {
    expect(getScreenBottomPadding("stack", -10)).toBe(24);
  });

  // Android's bottom navigation is in the layout and keeps the system
  // navigation inset for itself, so a tab screen needs breathing room only.
  it("gives an Android tab screen breathing room above its bottom navigation", () => {
    platform.OS = "android";

    expect(getScreenBottomPadding("tabbed", 0)).toBe(24);
    expect(getScreenBottomPadding("tabbed", 24)).toBe(24);
  });

  it("leaves the stack and modal modes alone on Android", () => {
    platform.OS = "android";

    expect(getScreenBottomPadding("stack", 24)).toBe(48);
    expect(getScreenBottomPadding("modal", 24)).toBe(40);
  });
});

describe("getFooterBottomPadding", () => {
  it("adds a native iOS tab bar when the safe area only reports the home indicator", () => {
    platform.OS = "ios";

    expect(getFooterBottomPadding("tabbed", 34, true)).toBe(99);
    expect(getFooterBottomPadding("stack", 14, true)).toBe(79);
  });

  it("does not double-count a native iOS tab bar already included in the inset", () => {
    platform.OS = "ios";

    expect(getFooterBottomPadding("tabbed", 83, true)).toBe(99);
  });

  it("caps a tab-hidden footer at the home indicator", () => {
    platform.OS = "ios";

    // A screen pushed over the tab bar can still be handed the tab-inflated
    // inset. Nothing sits below this footer but the home indicator, so paying
    // out the full 83 put a tab bar's worth of dead space under the buttons.
    expect(getFooterBottomPadding("stack", 83)).toBe(50);
    expect(getFooterBottomPadding("modal", 83)).toBe(50);
    expect(getFooterBottomPadding("tabbed", 83)).toBe(50);
  });

  it("passes an honest inset straight through, so the cap is a ceiling not a floor", () => {
    platform.OS = "ios";

    expect(getFooterBottomPadding("stack", 34)).toBe(50);
    expect(getFooterBottomPadding("stack", 14)).toBe(30);
    expect(getFooterBottomPadding("stack", 0)).toBe(16);
  });

  it("leaves only the home indicator beside a tab bar in the side column", () => {
    platform.OS = "ios";

    expect(getFooterBottomPadding("tabbed", 34, true, true)).toBe(34);
    expect(getFooterBottomPadding("tabbed", 0, true, true)).toBe(16);
  });

  it("gives an Android tab footer breathing room above its bottom navigation", () => {
    platform.OS = "android";

    expect(getFooterBottomPadding("tabbed", 0, true)).toBe(16);
    expect(getFooterBottomPadding("tabbed", 24, true)).toBe(16);
    expect(getFooterBottomPadding("stack", 24, true)).toBe(40);
  });
});

/**
 * The gutter has to line up with the leading edge of the navigation bar's
 * title, which is the platform's number rather than ours. On the shared 16, the
 * first thing under an iOS large title — a hero's meta row, a row of action
 * buttons — sat a few points to its left.
 */
describe("getScreenGutter", () => {
  it.each([
    [402, 874, 16],
    [393, 852, 16],
    [414, 896, 20],
    [440, 956, 20],
  ])("matches the inset UIKit gives a large title on a %i by %i iPhone", (width, height, inset) => {
    platform.OS = "ios";
    screen.width = width;
    screen.height = height;
    expect(getScreenGutter()).toBe(inset);
    // Held sideways it is the same phone.
    screen.width = height;
    screen.height = width;
    expect(getScreenGutter()).toBe(inset);
  });

  it("keeps a pill at the foot as wide as the tab bar on every iPhone", () => {
    for (const width of [402, 440]) {
      screen.width = width;
      screen.height = 900;
      expect(getScreenGutter() + getFootPillInset()).toBe(21);
    }
    platform.OS = "android";
    expect(getFootPillInset()).toBe(0);
  });

  it("keeps Material's inset on Android at any width", () => {
    platform.OS = "android";
    screen.width = 440;
    screen.height = 956;
    expect(getScreenGutter()).toBe(16);
  });
});

describe("getScreenSidePadding", () => {
  it("adds each side's safe area to the base", () => {
    expect(getScreenSidePadding({ left: 0, right: 74 }, 20)).toEqual({
      paddingLeft: 20,
      paddingRight: 94,
    });
  });

  it("is just the safe area with no base", () => {
    expect(getScreenSidePadding({ left: 12, right: 74 })).toEqual({
      paddingLeft: 12,
      paddingRight: 74,
    });
  });

  it("ignores a negative safe area", () => {
    expect(getScreenSidePadding({ left: -4, right: -1 }, 16)).toEqual({
      paddingLeft: 16,
      paddingRight: 16,
    });
  });
});

describe("getSideColumnTopOffset", () => {
  it("drops a top row to the camera when the status bar is in a side column", () => {
    expect(getSideColumnTopOffset({ top: 0, left: 0, right: 84 })).toBe(18);
  });

  it("adds nothing where the screen has a top inset", () => {
    expect(getSideColumnTopOffset({ top: 62, left: 0, right: 0 })).toBe(0);
    expect(getSideColumnTopOffset({ top: 24, left: 0, right: 84 })).toBe(0);
  });

  it("centres a taller row on the camera", () => {
    expect(getSideColumnTopOffset({ top: 0, left: 0, right: 84 }, 34)).toBe(14);
  });

  it("adds nothing with no inset on any side", () => {
    expect(getSideColumnTopOffset({ top: 0, left: 0, right: 0 })).toBe(0);
  });
});

describe("hasSideColumn", () => {
  it("is true when the status bar stands beside the screen (iPhone Duo)", () => {
    expect(hasSideColumn({ top: 0, left: 0, right: 62 })).toBe(true);
  });

  it("is false with a top inset, the status bar above the screen", () => {
    expect(hasSideColumn({ top: 59, left: 0, right: 0 })).toBe(false);
    expect(hasSideColumn({ top: 0, left: 0, right: 0 })).toBe(false);
  });
});
