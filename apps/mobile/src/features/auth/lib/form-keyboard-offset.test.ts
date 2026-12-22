import { describe, expect, it } from "vitest";
import { formKeyboardOffset, type FormKeyboardOffsetInput } from "./form-keyboard-offset";

// The open iPhone Duo with its keyboard and Passwords bar up.
const duo: FormKeyboardOffsetInput = {
  windowHeight: 669,
  keyboardHeight: 300,
  visibleTop: 16,
  fieldHeight: 52,
  minimum: 24,
};

describe("formKeyboardOffset", () => {
  it("keeps only the usual margin while the keyboard is down", () => {
    expect(formKeyboardOffset({ ...duo, keyboardHeight: 0 })).toBe(24);
  });

  it("asks the focused field to rise to the top of what the keyboard leaves", () => {
    // 669 - 300 - 16 - 52: the caret sits one field below the top margin.
    expect(formKeyboardOffset(duo)).toBe(301);
  });

  it("puts the whole field under the top margin", () => {
    const offset = formKeyboardOffset(duo);
    const keyboardTop = duo.windowHeight - duo.keyboardHeight;
    const caret = keyboardTop - offset;
    expect(caret - duo.fieldHeight).toBe(duo.visibleTop);
  });

  it("follows a taller keyboard on a phone", () => {
    const phone = { ...duo, windowHeight: 874, keyboardHeight: 336, visibleTop: 78 };
    expect(formKeyboardOffset(phone)).toBe(408);
  });

  it("never asks for less than the usual margin when the keyboard leaves little room", () => {
    expect(formKeyboardOffset({ ...duo, keyboardHeight: 640 })).toBe(24);
  });
});
