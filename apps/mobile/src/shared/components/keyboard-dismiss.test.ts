import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const keyboard = vi.hoisted(() => ({ dismiss: vi.fn(), isVisible: vi.fn() }));
vi.mock("react-native", () => ({ Keyboard: keyboard, Platform: { OS: "ios" } }));

import { TAP_CLOSES_KEYBOARD } from "./keyboard-dismiss";

describe("TAP_CLOSES_KEYBOARD", () => {
  beforeEach(() => vi.clearAllMocks());

  it("takes a tap only while the keyboard is up", () => {
    keyboard.isVisible.mockReturnValue(false);
    expect(TAP_CLOSES_KEYBOARD.onStartShouldSetResponder()).toBe(false);
    keyboard.isVisible.mockReturnValue(true);
    expect(TAP_CLOSES_KEYBOARD.onStartShouldSetResponder()).toBe(true);
  });

  it("closes the keyboard once the finger lifts", () => {
    TAP_CLOSES_KEYBOARD.onResponderRelease();
    expect(keyboard.dismiss).toHaveBeenCalledTimes(1);
  });
});

const source = path.resolve(import.meta.dirname, "../..");
const files = readdirSync(source, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(path.join(source, file), "utf8") }));

it("puts no Done button over any keyboard", () => {
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter(({ text }) => /inputAccessoryView/i.test(text))).toEqual([]);
});

// Without it the library puts a dragged page back where it was before the
// keyboard opened, in one jump, as the keyboard closes.
it("leaves a page where the finger left it as the keyboard closes", () => {
  const views = files.flatMap(
    ({ text }) => text.match(/<KeyboardAwareScrollView\n[^]*?\n\s*>\n/g) ?? [],
  );
  expect(views).toHaveLength(1);
  for (const view of views) expect(view).toMatch(/^\s*disableScrollOnKeyboardHide$/m);
});
