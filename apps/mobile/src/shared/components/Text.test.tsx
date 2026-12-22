import { act, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";
import { MAX_FONT_SCALE_COMPACT, mobileText } from "../theme/tokens";

const native = vi.hoisted(() => ({
  fontScale: 1,
  listeners: new Set<() => void>(),
  styles: [] as unknown[],
}));
vi.mock("react-native", async () => {
  const React = await import("react");
  const module = createReactNativeModule(React);
  return {
    ...module,
    Dimensions: {
      get: () => ({ width: 390, height: 844, scale: 3, fontScale: native.fontScale }),
      addEventListener: (_: string, listener: () => void) => {
        native.listeners.add(listener);
        return { remove: () => native.listeners.delete(listener) };
      },
    },
    Text: (props: Record<string, unknown>) => {
      native.styles.push(props.style);
      return React.createElement(module.Text, props);
    },
  };
});

let Text: (typeof import("./Text"))["Text"];
let readFontSize: (typeof import("./text-scale"))["readFontSize"];

beforeAll(async () => {
  ({ Text } = await import("./Text"));
  ({ readFontSize } = await import("./text-scale"));
});

beforeEach(() => {
  native.fontScale = 1;
  native.styles = [];
});

const drawnSize = () => readFontSize(native.styles.at(-1));

function changeTextSize(fontScale: number) {
  act(() => {
    native.fontScale = fontScale;
    native.listeners.forEach((listener) => listener());
  });
}

describe("Text", () => {
  // The size has to arrive as a style: React Native measures a changed style
  // again, but not text the platform scaled by itself.
  it("draws at a new size when the setting changes while the app is open", () => {
    render(<Text style={{ fontSize: 16 }}>Day Shift</Text>);
    expect(screen.getByText("Day Shift")).toHaveAttribute("data-allow-font-scaling", "false");
    expect(drawnSize()).toBe(16);
    changeTextSize(3.571);
    expect(drawnSize()).toBe(24);
    changeTextSize(0.75);
    expect(drawnSize()).toBe(12);
    changeTextSize(1);
    expect(drawnSize()).toBe(16);
  });

  it("keeps compact text on one line, truncating, under the compact ceiling", () => {
    native.fontScale = 2;
    render(
      <Text fit="compact" style={mobileText.badge}>
        Supervisor
      </Text>,
    );
    const text = screen.getByText("Supervisor");
    expect(text).toHaveAttribute("data-number-of-lines", "1");
    expect(text).toHaveAttribute("data-ellipsize-mode", "tail");
    expect(text).not.toHaveAttribute("data-adjusts-font-size-to-fit");
    expect(drawnSize()).toBeCloseTo(mobileText.badge.fontSize * MAX_FONT_SCALE_COMPACT);
  });

  it("holds fixed text, and text that opts out of scaling, at its designed size", () => {
    native.fontScale = 2;
    render(
      <Text fit="fixed" style={{ fontSize: 16 }}>
        Fri, Oct 9
      </Text>,
    );
    expect(screen.getByText("Fri, Oct 9")).toHaveAttribute("data-number-of-lines", "1");
    expect(drawnSize()).toBe(16);
    render(
      <Text allowFontScaling={false} style={{ fontSize: 20 }}>
        Good morning
      </Text>,
    );
    expect(drawnSize()).toBe(20);
  });

  it("lets a call site choose where the ellipsis goes", () => {
    render(
      <Text ellipsizeMode="middle" fit="compact">
        Skilled Nursing
      </Text>,
    );
    expect(screen.getByText("Skilled Nursing")).toHaveAttribute("data-ellipsize-mode", "middle");
  });
});
