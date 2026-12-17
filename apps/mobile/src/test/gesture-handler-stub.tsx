import * as React from "react";
import { View } from "react-native";

type GestureEvent = Record<string, unknown>;
type GestureHandler = (event: GestureEvent, state?: unknown) => void;

type ChainableGesture = {
  __handlers: Partial<Record<string, GestureHandler>>;
  /** Args each config method was called with, for asserting a gesture's setup. */
  __config: Partial<Record<string, unknown[]>>;
} & Record<string, (...args: unknown[]) => ChainableGesture>;

// Methods that register a callback vitest can invoke directly to drive a
// gesture without simulating real touch/pan input (react-native-gesture-handler
// gestures aren't otherwise testable under jsdom).
const GESTURE_HANDLER_METHODS = [
  "onTouchesDown",
  "onTouchesMove",
  "onStart",
  "onUpdate",
  "onChange",
  "onEnd",
  "onFinalize",
];

// Pure config methods — no callback to capture, just chainable no-ops.
const GESTURE_CONFIG_METHODS = [
  "activeCursor",
  "activeOffsetX",
  "activeOffsetY",
  "averageTouches",
  "blocksExternalGesture",
  "cancelsTouchesInView",
  "enabled",
  "failOffsetX",
  "failOffsetY",
  "hitSlop",
  "manualActivation",
  "maxDuration",
  "maxPointers",
  "minDistance",
  "minDuration",
  "minPointers",
  "minVelocity",
  "numberOfTaps",
  "requireExternalGestureToFail",
  "runOnJS",
  "shouldCancelWhenOutside",
  "simultaneousWithExternalGesture",
  "withRef",
  "withTestId",
];

// Every Gesture.Pan() built during a test is pushed here so tests can grab
// the instance currently wired to a component (usually `.at(-1)` right
// after render) and call e.g. `.__handlers.onStart?.({})` directly.
export const capturedPanGestures: ChainableGesture[] = [];

function createChainableGesture(): ChainableGesture {
  const gesture = { __handlers: {}, __config: {} } as ChainableGesture;

  for (const method of GESTURE_HANDLER_METHODS) {
    gesture[method] = (handler: unknown) => {
      gesture.__handlers[method] = handler as GestureHandler;
      return gesture;
    };
  }

  for (const method of GESTURE_CONFIG_METHODS) {
    gesture[method] = (...args: unknown[]) => {
      gesture.__config[method] = args;
      return gesture;
    };
  }

  return gesture;
}

function createPanGesture(): ChainableGesture {
  const gesture = createChainableGesture();
  capturedPanGestures.push(gesture);
  return gesture;
}

/**
 * Composition returns the first composed gesture rather than a fresh one.
 * Returning `createChainableGesture()` (as this used to) silently drops every
 * child's `__handlers`, so a composed gesture looks wired up but can't be
 * driven by a test at all.
 */
function composeGestures(...gestures: ChainableGesture[]): ChainableGesture {
  return gestures[0] ?? createChainableGesture();
}

export const Gesture = {
  Pan: createPanGesture,
  Tap: createChainableGesture,
  LongPress: createChainableGesture,
  Native: createChainableGesture,
  Fling: createChainableGesture,
  Pinch: createChainableGesture,
  Rotation: createChainableGesture,
  Hover: createChainableGesture,
  Race: composeGestures,
  Simultaneous: composeGestures,
  Exclusive: composeGestures,
};

export function GestureDetector({ children }: { children?: React.ReactNode }) {
  return React.createElement(React.Fragment, null, children);
}

export const GestureHandlerRootView = View;
