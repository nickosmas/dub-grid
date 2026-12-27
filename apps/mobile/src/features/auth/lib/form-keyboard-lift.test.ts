import { describe, expect, it } from "vitest";
import {
  formKeyboardLift,
  liftEasing,
  risingOpacity,
  topEdgeOpacity,
  type FormKeyboardLiftInput,
} from "./form-keyboard-lift";

// The open iPhone Duo's sign-in, email focused, with the keyboard and its
// Passwords bar up: the form's foot (the legal line) under the keyboard.
const duo: FormKeyboardLiftInput = {
  fieldTop: 120,
  formBottom: 470,
  keyboardTop: 405,
  visibleTop: 16,
  margin: 24,
};

describe("formKeyboardLift", () => {
  it("brings the whole form up above the keyboard when it fits", () => {
    // 470 + 24 - 405: the form's end lands its margin above the keyboard.
    expect(formKeyboardLift(duo)).toEqual({ lift: 89, beyond: 0 });
  });

  it("rises the same whichever field is focused, while the form fits", () => {
    expect(formKeyboardLift({ ...duo, fieldTop: 188 }).lift).toBe(89);
  });

  it("rises further when a message makes the form taller", () => {
    expect(formKeyboardLift({ ...duo, fieldTop: 188, formBottom: 556 }).lift).toBe(172);
  });

  it("stops with the focused field at the top, and leaves the rest to scroll to", () => {
    expect(formKeyboardLift({ ...duo, formBottom: 700 })).toEqual({ lift: 104, beyond: 215 });
  });

  it("doesn't move a form already clear of the keyboard, or push one down", () => {
    expect(formKeyboardLift({ ...duo, formBottom: 300 })).toEqual({ lift: 0, beyond: 0 });
    expect(formKeyboardLift({ ...duo, fieldTop: 4 }).lift).toBe(0);
  });
});

describe("topEdgeOpacity", () => {
  it("is gone by the time the edge reaches it", () => {
    expect(topEdgeOpacity(70, 0)).toBe(1);
    expect(topEdgeOpacity(70, 62)).toBe(0.5);
    expect(topEdgeOpacity(70, 70)).toBe(0);
    expect(topEdgeOpacity(70, 113)).toBe(0);
  });

  it("is whole at rest, however close to the edge", () => {
    expect(topEdgeOpacity(8, 0)).toBe(1);
    expect(topEdgeOpacity(8, 4)).toBe(0.5);
    expect(topEdgeOpacity(8, 8)).toBe(0);
  });
});

describe("risingOpacity", () => {
  it("fades what must leave, gone by the time its room is used up", () => {
    expect(risingOpacity(30, 0, 1)).toBe(1);
    expect(risingOpacity(30, 15, 1)).toBe(0.5);
    expect(risingOpacity(30, 30, 1)).toBe(0);
    expect(risingOpacity(30, 55, 1)).toBe(0);
    expect(risingOpacity(0, 5, 1)).toBe(0);
  });

  it("keeps what still fits whole all the way up", () => {
    expect(risingOpacity(60, 30, 0)).toBe(1);
    expect(risingOpacity(60, 55, 0)).toBe(1);
  });
});

describe("liftEasing", () => {
  it("never leaves its two ends, whatever the first and last frames say", () => {
    expect(liftEasing(-0.5)).toBe(0);
    expect(liftEasing(0)).toBe(0);
    expect(liftEasing(1)).toBe(1);
    expect(liftEasing(1.3)).toBe(1);
  });

  it("only ever moves forward", () => {
    const steps = Array.from({ length: 21 }, (_, step) => liftEasing(step / 20));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
});
