import { describe, expect, it } from "vitest";
import { circleOutline, cornerDash, fitDash, measurePath, rectOutline } from "./outline";
import { EMPTY_SCENES } from "./scenes";
import { daySceneShapes } from "./day-scene";
import { weekSceneShapes } from "./week-scene";

function period(dash: string, count: number): number {
  const [on, off] = dash.split(" ").map(Number);
  return count * (on + off);
}

describe("rectOutline", () => {
  it("starts at the middle of the top edge", () => {
    expect(rectOutline(12, 6, 18, 104, 7).startsWith("M21 6H23A7 7")).toBe(true);
  });

  it("measures a rounded rect's perimeter", () => {
    const measured = measurePath(rectOutline(12, 6, 18, 104, 7));
    expect(measured?.closed).toBe(true);
    expect(measured?.length).toBeCloseTo(2 * 4 + 2 * 90 + 2 * Math.PI * 7, 6);
  });

  it("caps the corner radius at half the shorter side", () => {
    const measured = measurePath(rectOutline(0, 0, 40, 20, 30));
    expect(measured?.length).toBeCloseTo(2 * 20 + 2 * Math.PI * 10, 6);
  });
});

describe("circleOutline", () => {
  it("measures the circumference, from the circle's right", () => {
    const d = circleOutline(58, 70, 40);
    expect(d.startsWith("M98 70")).toBe(true);
    expect(measurePath(d)?.length).toBeCloseTo(2 * Math.PI * 40, 6);
  });
});

describe("fitDash", () => {
  it("repeats a whole number of times around a closed outline", () => {
    const length = 2 * 4 + 2 * 90 + 2 * Math.PI * 7;
    const dash = fitDash("7 5", length, true);
    expect(period(dash, 19)).toBeCloseTo(length, 1);
  });

  it("keeps the donut's one gap", () => {
    expect(fitDash("200 51.33", 2 * Math.PI * 40, true)).toBe("199.9979 51.3295");
  });

  it("starts and ends an open line on a dash", () => {
    const [on, off] = fitDash("8 7", 90, false).split(" ").map(Number);
    expect(6 * on + 5 * off).toBeCloseTo(90, 2);
  });

  it("takes an even number of repeats when asked, so a rect is symmetric", () => {
    const length = 2 * 4 + 2 * 90 + 2 * Math.PI * 7;
    expect(period(fitDash("8 4", length, true, true), 20)).toBeCloseTo(length, 1);
  });

  it("leaves a pattern it can't fit as written", () => {
    expect(fitDash("4 2 1", 50, true)).toBe("4 2 1");
  });
});

describe("cornerDash", () => {
  const bubble =
    "M116 12H172A16 16 0 0 1 188 28V56A16 16 0 0 1 172 72H130L106 90L116 72A16 16 0 0 1 100 56V28A16 16 0 0 1 116 12Z";
  const lengths = (dash: string) => dash.split(" ").map(Number);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  it("lays one dash pattern exactly once around the outline", () => {
    const dashed = cornerDash(bubble, "4 2");
    expect(dashed).not.toBeNull();
    expect(sum(lengths(dashed!.dash))).toBeCloseTo(measurePath(dashed!.d)!.length, 1);
    expect(lengths(dashed!.dash).length % 2).toBe(0);
  });

  it("puts a dash across every sharp corner of the tail", () => {
    const dashed = cornerDash(bubble, "4 2")!;
    const pattern = lengths(dashed.dash);
    const total = sum(pattern);
    // Distances along the restarted path, which begins halfway along 130,72 to 106,90.
    const leg = Math.hypot(24, 18) / 2;
    const corners = [leg, leg + Math.hypot(10, 18)];
    for (const at of corners) {
      let position = (at + dashed.offset) % total;
      let i = 0;
      while (position >= pattern[i]) position -= pattern[i++];
      expect(i % 2, `corner at ${at}`).toBe(0);
    }
  });

  it("leaves a smooth outline to the even pattern", () => {
    expect(cornerDash(rectOutline(0, 0, 40, 20, 10), "4 2")).toBeNull();
  });
});

describe("every dashed scene", () => {
  const shapes = [
    ...Object.values(EMPTY_SCENES).flat(),
    ...weekSceneShapes("me-week-empty", {
      letters: ["S", "M", "T", "W", "T", "F", "S"],
      todayIndex: 1,
    }),
    ...daySceneShapes({ weekday: "MON", date: 2 }),
  ];

  it("has an outline the renderer can measure", () => {
    for (const shape of shapes) {
      if (!shape.dash || shape.shape !== "path") continue;
      expect(measurePath(shape.d), shape.d).not.toBeNull();
    }
  });
});
