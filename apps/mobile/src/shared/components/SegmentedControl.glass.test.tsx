import { act, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeGlassSwitchProps } from "../../../modules/glass-switch";
import { createReactNativeModule } from "../../test/native";

const native = vi.hoisted(() => ({ props: null as unknown }));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("../lib/haptics", () => ({ hapticSelection: vi.fn() }));
vi.mock("expo-glass-effect", () => ({
  isLiquidGlassAvailable: () => true,
  GlassView: () => null,
}));
vi.mock("../../../modules/glass-switch", () => ({
  NativeGlassSwitch: (props: NativeGlassSwitchProps) => {
    native.props = props;
    return <div data-testid="uikit-switch" />;
  },
}));

let SegmentedControl: (typeof import("./SegmentedControl"))["SegmentedControl"];

beforeAll(async () => {
  SegmentedControl = (await import("./SegmentedControl")).SegmentedControl;
});

const switchProps = () => native.props as NativeGlassSwitchProps;
const select = (index: number) =>
  act(async () => switchProps().onSelect({ nativeEvent: { index } } as never));
const options = [
  { value: "mine", label: "My schedule" },
  { value: "team", label: "Team" },
] as const;

describe("SegmentedControl on Liquid Glass", () => {
  beforeEach(() => {
    native.props = null;
  });

  it("is UIKit's own control on Home, and reports the option chosen", async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl options={options} stretch track="tint" value="mine" onChange={onChange} />,
    );
    expect(switchProps().labels).toEqual(["My schedule", "Team"]);
    expect(switchProps().selectedIndex).toBe(0);
    await select(1);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("team");
  });

  it("says nothing when the thumb settles back where it was", async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl options={options} stretch track="tint" value="mine" onChange={onChange} />,
    );
    await select(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stays drawn by the app away from Home", () => {
    render(<SegmentedControl options={options} value="mine" onChange={vi.fn()} />);
    expect(screen.queryByTestId("uikit-switch")).toBeNull();
    expect(screen.getByText("Team")).toBeTruthy();
  });
});
