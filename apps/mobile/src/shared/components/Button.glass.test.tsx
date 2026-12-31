import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";
import { fadedFill } from "../theme/faded-fill";
import { mobileColors } from "../theme/tokens";

type GlassProps = { children?: ReactNode; tintColor?: string; isInteractive?: boolean };
const glass = vi.hoisted(() => ({ props: null as unknown }));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("../lib/haptics", () => ({
  hapticSelection: vi.fn(),
  hapticImpact: vi.fn(),
  hapticNotify: vi.fn(),
}));
vi.mock("expo-glass-effect", () => ({
  isLiquidGlassAvailable: () => true,
  GlassView: (props: GlassProps) => {
    glass.props = props;
    return <div data-testid="glass">{props.children}</div>;
  },
}));

let Button: (typeof import("./Button"))["Button"];

beforeAll(async () => {
  Button = (await import("./Button")).Button;
});

beforeEach(() => {
  glass.props = null;
});

const drawn = () => glass.props as GlassProps;

describe("Button on Liquid Glass", () => {
  it.each([
    ["primary", mobileColors.buttonPrimaryBg],
    ["danger", mobileColors.buttonDangerBg],
    ["success", mobileColors.buttonSuccessBg],
    ["warning", mobileColors.buttonWarningBg],
    ["secondary", mobileColors.controlSecondaryBg],
    ["neutral", mobileColors.controlNeutralBg],
    ["plain", mobileColors.controlNeutralBg],
  ] as const)("tints the glass of a %s button with its fill", (tone, fill) => {
    const onPress = vi.fn();
    render(<Button label="Save" onPress={onPress} tone={tone} />);

    expect(screen.getByTestId("glass")).toHaveTextContent("Save");
    expect(drawn()).toMatchObject({ tintColor: fill, isInteractive: true });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each(["link", "ghost"] as const)("leaves a %s button as text", (tone) => {
    render(<Button label="Skip" onPress={vi.fn()} tone={tone} />);
    expect(screen.queryByTestId("glass")).toBeNull();
  });

  it("stays a flat fill inline with content", () => {
    const onPress = vi.fn();
    render(<Button inline label="Try again" onPress={onPress} tone="secondary" />);
    expect(screen.queryByTestId("glass")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("fades the tint and stops answering touch while it can't be pressed", () => {
    render(<Button disabled label="Save" onPress={vi.fn()} />);
    expect(drawn()).toMatchObject({
      tintColor: fadedFill(mobileColors.buttonPrimaryBg),
      isInteractive: false,
    });
  });

  it("keeps its full color while it works", () => {
    render(<Button label="Save" loading onPress={vi.fn()} />);
    expect(drawn()).toMatchObject({ tintColor: mobileColors.buttonPrimaryBg });
  });
});
