import { describe, expect, it } from "vitest";
import { formKeyboardScroll, type FormKeyboardScrollInput } from "./form-keyboard-scroll";

// The open iPhone Duo's sign-in, email focused, with the keyboard and its
// Passwords bar up: the form's foot (the legal line) under the keyboard.
const duo: FormKeyboardScrollInput = {
  fieldTop: 120,
  formBottom: 470,
  keyboardTop: 405,
  visibleTop: 16,
  margin: 24,
};

describe("formKeyboardScroll", () => {
  it("brings the whole form up above the keyboard when it fits", () => {
    // 470 + 24 - 405: the form's end lands its margin above the keyboard.
    expect(formKeyboardScroll(duo)).toBe(89);
  });

  it("gives the same scroll whichever field is focused, while the form fits", () => {
    expect(formKeyboardScroll({ ...duo, fieldTop: 188 })).toBe(89);
  });

  it("stops with the focused field at the top when the rest doesn't fit", () => {
    // A form taller than the room left (large text): the field may rise 104.
    expect(formKeyboardScroll({ ...duo, formBottom: 700 })).toBe(104);
  });

  it("doesn't move a form already clear of the keyboard", () => {
    expect(formKeyboardScroll({ ...duo, formBottom: 300 })).toBe(0);
  });

  it("brings a field above the top back down into view", () => {
    expect(formKeyboardScroll({ ...duo, fieldTop: 4 })).toBe(-12);
  });
});
