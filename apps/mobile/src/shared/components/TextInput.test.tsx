import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";
import { mobileText } from "../theme/tokens";
import { TextInput } from "./TextInput";
import { readFontSize } from "./text-scale";

const native = vi.hoisted(() => ({ fontScale: 1, styles: [] as unknown[] }));
vi.mock("react-native", async () => {
  const React = await import("react");
  return {
    ...createReactNativeModule(React),
    Dimensions: {
      get: () => ({ width: 390, height: 844, scale: 3, fontScale: native.fontScale }),
      addEventListener: () => ({ remove: () => {} }),
    },
    TextInput: React.forwardRef((props: Record<string, unknown>, _ref) => {
      native.styles.push(props.style);
      return null;
    }),
  };
});

const drawnStyle = () =>
  Object.assign({}, ...[native.styles.at(-1)].flat(Infinity).filter(Boolean)) as {
    lineHeight?: number;
  };

beforeEach(() => {
  native.fontScale = 1;
  native.styles = [];
});

describe("TextInput", () => {
  it.each([1, 1.4])("drops a one-line field's line height at text size %s", (fontScale) => {
    native.fontScale = fontScale;
    render(<TextInput style={mobileText.input} />);
    expect(drawnStyle().lineHeight).toBeUndefined();
    expect(readFontSize(native.styles.at(-1))).toBeGreaterThanOrEqual(mobileText.input.fontSize);
  });

  it("keeps the line height of a field with several lines", () => {
    render(<TextInput multiline style={mobileText.body} />);
    expect(drawnStyle().lineHeight).toBe(mobileText.body.lineHeight);
  });
});
