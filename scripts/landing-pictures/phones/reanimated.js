// The app's test stand-in, saying where a view truly is: words over Home's
// colors turn from white to dark by it.
export * from "../../../apps/mobile/src/test/reanimated-stub.tsx";
export { default } from "../../../apps/mobile/src/test/reanimated-stub.tsx";
export function measure(ref) {
  const box = ref.current?.getBoundingClientRect?.();
  if (!box) return null;
  const { x, y, width, height } = box;
  return { x: 0, y: 0, width, height, pageX: x, pageY: y };
}
