import { act, render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Layout = { nativeEvent: { layout: { width: number } } };
type TextLayout = { nativeEvent: { lines: { width: number }[] } };

const native = vi.hoisted(() => ({
  layoutSlot: undefined as ((event: Layout) => void) | undefined,
  measureLabel: undefined as ((event: TextLayout) => void) | undefined,
  shownFontSize: undefined as number | undefined,
}));

vi.mock("react-native", () => ({
  Dimensions: {
    get: () => ({ fontScale: 1 }),
    addEventListener: () => ({ remove: () => {} }),
  },
  StyleSheet: { create: <T,>(styles: T) => styles },
  View: (props: { onLayout?: (event: Layout) => void; children?: ReactNode }) => {
    if (props.onLayout) native.layoutSlot = props.onLayout;
    return createElement("div", null, props.children);
  },
}));

vi.mock("./Text", () => {
  type Style = { fontSize?: number } | null | undefined | Style[];
  const fontSize = (style: Style): number | undefined =>
    Array.isArray(style)
      ? style.map(fontSize).reduce((last, size) => size ?? last, undefined)
      : (style?.fontSize ?? undefined);
  return {
    Text: (props: { onTextLayout?: (event: TextLayout) => void; style: Style }) => {
      if (props.onTextLayout) native.measureLabel = props.onTextLayout;
      else native.shownFontSize = fontSize(props.style);
      return null;
    },
  };
});

import { FitText } from "./FitText";

const slotIs = (width: number) =>
  act(() => native.layoutSlot?.({ nativeEvent: { layout: { width } } }));
const labelIs = (width: number) =>
  act(() => native.measureLabel?.({ nativeEvent: { lines: [{ width }] } }));

describe("FitText filling its row", () => {
  beforeEach(() => {
    render(
      <FitText fill style={{ fontSize: 20 }}>
        Thu 3:30 PM - Fri 12:00 AM
      </FitText>,
    );
    labelIs(200);
    slotIs(160);
  });

  it("shrinks for a row even a hair narrower, as a countdown's next minute leaves it", () => {
    expect(native.shownFontSize).toBeCloseTo(16);
    slotIs(159.6);
    expect(native.shownFontSize).toBeCloseTo(15.96);
  });

  it("grows back when the row gets wider", () => {
    slotIs(180);
    expect(native.shownFontSize).toBeCloseTo(18);
    slotIs(240);
    expect(native.shownFontSize).toBe(20);
  });
});
