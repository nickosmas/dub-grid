import { describe, expect, it } from "vitest";
import { WEEK_SCENE_HEIGHT, weekSceneShapes } from "./week-scene";

const MONDAY_FIRST = ["M", "T", "W", "T", "F", "S", "S"];

describe("weekSceneShapes", () => {
  it("labels the days in the week's own order, under thin dashed pills", () => {
    const shapes = weekSceneShapes("me-week-empty", { letters: MONDAY_FIRST, todayIndex: 1 });
    expect(
      shapes.filter((s) => s.shape === "text").map((s) => s.shape === "text" && s.text),
    ).toEqual(MONDAY_FIRST);
    const pills = shapes.filter((s) => s.shape === "rect");
    expect(pills).toHaveLength(7);
    for (const pill of pills) {
      expect(pill).toMatchObject({ width: 20, height: 62, rx: 10, strokeWidth: 2, dash: "4 2" });
    }
  });

  it("spans the scene's width, with letters inside its height", () => {
    const shapes = weekSceneShapes("me-week-empty", { letters: MONDAY_FIRST, todayIndex: -1 });
    const pills = shapes.filter((s) => s.shape === "rect");
    const last = pills[6];
    expect(pills[0].shape === "rect" && pills[0].x).toBe(1);
    expect(last.shape === "rect" && last.x + last.width).toBeCloseTo(199, 2);
    for (const letter of shapes.filter((s) => s.shape === "text")) {
      expect(letter.shape === "text" && letter.y).toBeLessThan(WEEK_SCENE_HEIGHT);
    }
  });

  it("fills and checks only the days before today in a finished week", () => {
    const shapes = weekSceneShapes("me-week-done", { letters: MONDAY_FIRST, todayIndex: 3 });
    const bars = shapes.filter((s) => s.shape === "rect");
    expect(bars.map((s) => s.fill === "ink")).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(shapes.filter((s) => s.shape === "path")).toHaveLength(3);
    expect(shapes.some((s) => s.shape === "circle")).toBe(false);
  });
});
