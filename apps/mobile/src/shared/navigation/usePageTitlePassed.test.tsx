import { act, renderHook } from "@testing-library/react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";

vi.mock("react-native", async () =>
  createReactNativeModule(await import("react"), { platformOS: "ios" }),
);
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 56, bottom: 34, left: 0, right: 0 }),
}));

import { usePageTitlePassed } from "./usePageTitlePassed";

const scrolledTo = (y: number) =>
  ({ nativeEvent: { contentOffset: { x: 0, y } } }) as NativeSyntheticEvent<NativeScrollEvent>;

describe("usePageTitlePassed", () => {
  it("names the bar only once the page's own title is under it", () => {
    const { result } = renderHook(() => usePageTitlePassed());
    act(() =>
      result.current.onTitleLayout({
        nativeEvent: { layout: { x: 0, y: 4, width: 300, height: 146 } },
      } as LayoutChangeEvent),
    );
    // At rest iOS holds the page at minus the bar: 56 + 44.
    act(() => result.current.onScroll(scrolledTo(-100)));
    expect(result.current.passed).toBe(false);
    act(() => result.current.onScroll(scrolledTo(49)));
    expect(result.current.passed).toBe(false);
    act(() => result.current.onScroll(scrolledTo(50)));
    expect(result.current.passed).toBe(true);
    act(() => result.current.onScroll(scrolledTo(0)));
    expect(result.current.passed).toBe(false);
  });
});
