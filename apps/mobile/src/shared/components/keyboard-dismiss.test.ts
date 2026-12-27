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

it("puts no Done button over any keyboard", () => {
  const source = path.resolve(import.meta.dirname, "../..");
  const files = readdirSync(source, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file),
  );
  expect(files.length).toBeGreaterThan(100);
  expect(
    files.filter((file) =>
      /inputAccessoryView/i.test(readFileSync(path.join(source, file), "utf8")),
    ),
  ).toEqual([]);
});
