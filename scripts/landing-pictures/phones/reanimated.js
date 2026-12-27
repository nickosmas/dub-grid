// The app's test stand-in, with two things a picture needs. A value that moves
// is drawn where it ends, so a progress bar isn't left empty, and `measure` says
// where a view truly is, which words over Home's colors take their ink from.
import { useReducer, useRef } from "react";

export * from "../../../apps/mobile/src/test/reanimated-stub.tsx";
export { default } from "../../../apps/mobile/src/test/reanimated-stub.tsx";
export function useSharedValue(initial) {
  const [, redraw] = useReducer((count) => count + 1, 0);
  const shared = useRef(null);
  if (!shared.current) {
    let current = initial;
    shared.current = {
      get value() {
        return current;
      },
      set value(next) {
        if (Object.is(next, current)) return;
        current = next;
        // Only a number is drawn from; anything else is the app's own bookkeeping.
        if (typeof next === "number") redraw();
      },
    };
  }
  return shared.current;
}
export function measure(ref) {
  const box = ref.current?.getBoundingClientRect?.();
  if (!box) return null;
  const { x, y, width, height } = box;
  return { x: 0, y: 0, width, height, pageX: x, pageY: y };
}
