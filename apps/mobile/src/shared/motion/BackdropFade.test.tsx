import { act, render, screen } from "@testing-library/react";
import { Text } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackdropFade } from "./BackdropFade";

const look = (id: string, label = id) => (
  <BackdropFade id={id}>
    <Text>{label}</Text>
  </BackdropFade>
);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("BackdropFade", () => {
  it("updates one look in place", () => {
    const { rerender } = render(look("blue", "blue"));
    rerender(look("blue", "blue again"));
    expect(screen.queryByText("blue")).toBeNull();
    expect(screen.getByText("blue again")).toBeTruthy();
  });

  it("keeps the old look under the new one until it has covered it", () => {
    const { rerender } = render(look("blue"));
    rerender(look("sky"));
    expect(screen.getByText("blue")).toBeTruthy();
    expect(screen.getByText("sky")).toBeTruthy();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.queryByText("blue")).toBeNull();
    expect(screen.getByText("sky")).toBeTruthy();
  });

  it("holds every look it passed through when they change quickly", () => {
    const { rerender } = render(look("blue"));
    rerender(look("sky"));
    rerender(look("blue"));
    expect(screen.getAllByText("blue")).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getAllByText("blue")).toHaveLength(1);
  });
});
