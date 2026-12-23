import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";

const motion = vi.hoisted(() => ({ enabled: true }));

vi.mock("react-native", async () => {
  const React = await import("react");
  const native = createReactNativeModule(React);
  const Base = native.Pressable as ComponentType<Record<string, unknown>>;
  // The shared stub reports no layout for a Pressable, and the thumb needs one.
  const Pressable = ({ onLayout, ...props }: Record<string, unknown>) => {
    React.useEffect(() => {
      (onLayout as ((event: unknown) => void) | undefined)?.({
        nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 32 } },
      });
    }, [onLayout]);
    return <Base {...props} />;
  };
  return { ...native, Pressable };
});
vi.mock("../lib/haptics", () => ({ hapticSelection: vi.fn() }));
vi.mock("../motion/useMotionPreference", () => ({
  useMotionPreference: () => ({ enabled: motion.enabled, d: (ms: number) => ms }),
}));
vi.mock("expo-glass-effect", () => ({
  isLiquidGlassAvailable: () => true,
  GlassView: ({
    glassEffectStyle,
    children,
  }: {
    glassEffectStyle: string | { style: string };
    children?: ReactNode;
  }) =>
    typeof glassEffectStyle === "string" ? (
      <div data-testid="track-glass">{children}</div>
    ) : (
      <div data-glass={glassEffectStyle.style} data-testid="lens" />
    ),
}));

let SegmentedControl: (typeof import("./SegmentedControl"))["SegmentedControl"];

beforeAll(async () => {
  SegmentedControl = (await import("./SegmentedControl")).SegmentedControl;
});
beforeEach(() => {
  motion.enabled = true;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const control = (value: string, track?: "tint") => (
  <SegmentedControl
    onChange={vi.fn()}
    options={[
      { value: "mine", label: "My schedule" },
      { value: "team", label: "Team" },
    ]}
    track={track}
    value={value}
  />
);
const glass = () => screen.getByTestId("lens").getAttribute("data-glass");

describe("SegmentedControl's lens", () => {
  it("is solid at rest, glass while it slides, and solid again", () => {
    const { rerender } = render(control("mine", "tint"));
    expect(glass()).toBe("none");

    rerender(control("team", "tint"));
    expect(glass()).toBe("clear");

    act(() => void vi.advanceTimersByTime(1000));
    expect(glass()).toBe("none");
  });

  it("is glass for as long as the chosen segment is held", () => {
    render(control("mine", "tint"));
    const chosen = screen.getByRole("button", { name: "My schedule" });
    fireEvent.mouseDown(chosen);
    act(() => void vi.advanceTimersByTime(1000));
    expect(glass()).toBe("clear");

    fireEvent.mouseUp(chosen);
    act(() => void vi.advanceTimersByTime(1000));
    expect(glass()).toBe("none");
  });

  it("stays solid when another segment is only touched", () => {
    render(control("mine", "tint"));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Team" }));
    expect(glass()).toBe("none");
  });

  it("is never drawn with Reduce Motion on, or on a plain track", () => {
    render(control("mine"));
    expect(screen.queryByTestId("lens")).toBeNull();

    motion.enabled = false;
    render(control("mine", "tint"));
    expect(screen.queryByTestId("lens")).toBeNull();
  });
});
