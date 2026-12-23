import { act, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";

const hapticSelection = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => {
  const React = await import("react");
  const native = createReactNativeModule(React);
  const Base = native.Pressable as ComponentType<Record<string, unknown>>;
  // The shared stub reports no layout for a Pressable, and a drag needs one.
  const Pressable = ({ onLayout, ...props }: Record<string, unknown>) => {
    React.useEffect(() => {
      const x = props.accessibilityLabel === "Team" ? 100 : 0;
      (onLayout as ((event: unknown) => void) | undefined)?.({
        nativeEvent: { layout: { x, y: 0, width: 100, height: 32 } },
      });
    }, [onLayout, props.accessibilityLabel]);
    return <Base {...props} />;
  };
  return { ...native, Pressable };
});
vi.mock("../lib/haptics", () => ({ hapticSelection }));

let capturedPanGestures: (typeof import("../../test/gesture-handler-stub"))["capturedPanGestures"];
let SegmentedControl: (typeof import("./SegmentedControl"))["SegmentedControl"];

beforeAll(async () => {
  capturedPanGestures = (await import("../../test/gesture-handler-stub")).capturedPanGestures;
  SegmentedControl = (await import("./SegmentedControl")).SegmentedControl;
});
beforeEach(() => {
  hapticSelection.mockClear();
  capturedPanGestures.length = 0;
});

function setup(disabled = false) {
  const onChange = vi.fn();
  const control = () => (
    <SegmentedControl
      disabled={disabled}
      onChange={onChange}
      options={[
        { value: "mine", label: "My schedule" },
        { value: "team", label: "Team" },
      ]}
      value="mine"
    />
  );
  const { rerender } = render(control());
  return Object.assign(onChange, { renderAgain: () => rerender(control()) });
}
const handler = (name: string) => capturedPanGestures.at(-1)!.__handlers[name]!;
const TOUCH_X = 50;
let fingerX = TOUCH_X;
const start = () =>
  act(() => {
    fingerX = TOUCH_X;
    handler("onTouchesDown")({ allTouches: [{ x: TOUCH_X }] }, { fail: vi.fn() });
    handler("onStart")({});
  });
const move = (by: number) =>
  act(() => {
    fingerX = TOUCH_X + by;
    handler("onUpdate")({ x: fingerX });
  });
const end = (velocityX = 0, success = true) =>
  act(() => handler("onEnd")({ x: fingerX, velocityX }, success));

describe("dragging SegmentedControl's thumb", () => {
  it("chooses the segment it is let go nearest, and not before", () => {
    const onChange = setup();
    start();
    move(70);
    expect(onChange).not.toHaveBeenCalled();
    end();
    expect(onChange).toHaveBeenCalledExactlyOnceWith("team");
    expect(hapticSelection).toHaveBeenCalledOnce();
  });

  it("changes nothing when it is let go near where it began", () => {
    const onChange = setup();
    start();
    move(30);
    end();
    expect(onChange).not.toHaveBeenCalled();
    expect(hapticSelection).not.toHaveBeenCalled();
  });

  it("follows a flick", () => {
    const onChange = setup();
    start();
    move(20);
    end(900);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("team");
    expect(hapticSelection).toHaveBeenCalledOnce();
  });

  it("follows a flick too quick to report a move", () => {
    const onChange = setup();
    start();
    fingerX = TOUCH_X + 20;
    end(900);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("team");
  });

  it("keeps one gesture across renders, so a render mid-drag doesn't drop the finger", () => {
    const onChange = setup();
    const built = capturedPanGestures.length;
    start();
    onChange.renderAgain();
    expect(capturedPanGestures).toHaveLength(built);
  });

  it("goes back when the system takes the touch away", () => {
    const onChange = setup();
    start();
    move(90);
    end(0, false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("starts only on the thumb", () => {
    setup();
    const fail = vi.fn();
    handler("onTouchesDown")({ allTouches: [{ x: 50 }] }, { fail });
    expect(fail).not.toHaveBeenCalled();
    handler("onTouchesDown")({ allTouches: [{ x: 150 }] }, { fail });
    expect(fail).toHaveBeenCalledOnce();
  });

  it("is off while the control is disabled", () => {
    setup(true);
    expect(screen.getByRole("button", { name: "Team" })).toBeTruthy();
    expect(capturedPanGestures.at(-1)!.__config.enabled).toEqual([false]);
  });
});
