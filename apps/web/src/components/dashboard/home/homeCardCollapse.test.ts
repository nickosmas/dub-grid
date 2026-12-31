import { describe, expect, it } from "vitest";
import {
  homeCardAt,
  homeCardFiller,
  homeCardScrollFor,
  homeCardSteps,
  type HomeCardRest,
  type HomeCardTop,
} from "./homeCardCollapse";

const MANAGER: HomeCardRest = {
  date: 20,
  greeting: 80,
  greetingFont: 32,
  nameBelow: true,
  oneLineWidth: 384,
  roomWidth: 336,
  hasSwitch: true,
  figures: 196,
  figureFont: 48,
  figuresLabeled: true,
};
const STAFF: HomeCardRest = {
  ...MANAGER,
  greeting: 42,
  nameBelow: false,
  oneLineWidth: 300,
  figures: 94,
  figureFont: 60,
  figuresLabeled: false,
};
const height = (top: HomeCardTop) =>
  top.pad +
  top.date +
  top.greeting +
  top.switchGap +
  top.switchHeight +
  top.period +
  top.figures +
  top.rule;

describe.each([
  ["a manager", MANAGER],
  ["a staff member", STAFF],
  ["a card without the view switch", { ...STAFF, hasSwitch: false }],
])("the Home card's top for %s", (_who, rest) => {
  const steps = homeCardSteps(rest);
  const end = steps[steps.length - 1];

  it("shrinks by exactly what is scrolled, so the days stay under it", () => {
    const whole = height(steps[0].top);
    for (let scrollTop = 0; scrollTop <= end.at; scrollTop += 1) {
      const { top, shrunk } = homeCardAt(steps, scrollTop);
      expect(shrunk).toBe(scrollTop);
      expect(height(top)).toBeCloseTo(whole - scrollTop, 5);
    }
  });

  it("only ever moves forward", () => {
    const at = steps.map((step) => step.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(at.length);
  });

  it("ends as the greeting and the view switch alone", () => {
    const { top } = homeCardAt(steps, end.at + 500);
    expect(top).toMatchObject({ date: 0, period: 0, figures: 0 });
    expect(top.greeting).toBeGreaterThan(0);
    expect(top.switchHeight).toBe(rest.hasSwitch ? 32 : 0);
  });
});

describe("homeCardAt", () => {
  it("is whole before anything is scrolled, and past the top's bounce", () => {
    const steps = homeCardSteps(MANAGER);
    expect(homeCardAt(steps, 0).top).toEqual(steps[0].top);
    expect(homeCardAt(steps, -40).top).toEqual(steps[0].top);
  });

  it("never shows the name twice", () => {
    const steps = homeCardSteps(MANAGER);
    for (let scrollTop = 0; scrollTop <= steps[3].at; scrollTop += 1) {
      const { nameBelow, nameBeside } = homeCardAt(steps, scrollTop).top;
      expect(Math.min(nameBelow, nameBeside)).toBeLessThan(0.21);
    }
    expect(homeCardAt(steps, steps[3].at).top).toMatchObject({ nameBelow: 0, nameBeside: 1 });
  });

  it("leaves a name already beside the greeting where it is", () => {
    const steps = homeCardSteps(STAFF);
    expect(homeCardAt(steps, steps[3].at).top).toMatchObject({ nameBelow: 1, nameBeside: 0 });
  });
});

describe("homeCardSteps", () => {
  it("fits a long name on the one line it ends on", () => {
    const steps = homeCardSteps({ ...MANAGER, oneLineWidth: 672 });
    expect(steps[3].top.greetingScale * 672).toBeLessThanOrEqual(336);
  });
});

describe("homeCardFiller", () => {
  const steps = homeCardSteps(MANAGER);

  it("adds nothing when the days fit, or scroll past the whole collapse", () => {
    expect(homeCardFiller(steps, 0)).toBe(0);
    expect(homeCardFiller(steps, steps[3].at + 1)).toBe(0);
  });

  it("lets a short scroll finish the form it started", () => {
    expect(homeCardFiller(steps, 10)).toBe(steps[1].at - 10);
    expect(homeCardFiller(steps, steps[1].at + 1)).toBe(steps[2].at - steps[1].at - 1);
  });
});

describe("homeCardScrollFor", () => {
  const steps = homeCardSteps(MANAGER);
  const viewHeight = 560;
  const whole = height(steps[0].top);
  const last = height(steps[3].top);

  it("stays put for a row in view", () => {
    const row = { rowTop: whole + 6, rowBottom: whole + 60 };
    expect(homeCardScrollFor({ steps, ...row, scrollTop: 0, viewHeight })).toBe(0);
  });

  it("scrolls down only until a row below is whole", () => {
    const row = { rowTop: 800, rowBottom: 860 };
    expect(homeCardScrollFor({ steps, ...row, scrollTop: 0, viewHeight })).toBe(860 + 12 - 560);
  });

  it("brings back a row hidden under the shrunk top", () => {
    const scrollTop = steps[3].at + 200;
    const row = { rowTop: scrollTop + 10, rowBottom: scrollTop + 70 };
    const next = homeCardScrollFor({ steps, ...row, scrollTop, viewHeight });
    expect(row.rowTop).toBeGreaterThanOrEqual(next + last);
  });
});
