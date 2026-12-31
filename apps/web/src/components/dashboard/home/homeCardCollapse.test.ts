import { describe, expect, it } from "vitest";
import {
  homeCardAt,
  homeCardCollapse,
  homeCardFiller,
  homeCardScrollFor,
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
};
const STAFF: HomeCardRest = {
  ...MANAGER,
  greeting: 42,
  nameBelow: false,
  oneLineWidth: 300,
  figures: 94,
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
  const collapse = homeCardCollapse(rest);
  const { end } = collapse;
  const at = (scrollTop: number) => homeCardAt(collapse, scrollTop).top;
  const every = Array.from({ length: Math.floor(end) + 1 }, (_, scrollTop) => scrollTop);

  it("shrinks by exactly what is scrolled, so the days stay under it", () => {
    for (const scrollTop of every) {
      expect(homeCardAt(collapse, scrollTop).shrunk).toBe(scrollTop);
      expect(height(at(scrollTop))).toBeCloseTo(height(at(0)) - scrollTop, 5);
    }
  });

  it("never cuts off what is leaving: it always fits the room it has left", () => {
    for (const scrollTop of every) {
      const top = at(scrollTop);
      expect(top.dateScale * rest.date).toBeLessThanOrEqual(top.date + 0.001);
      expect(top.periodScale * 50).toBeLessThanOrEqual(top.period + 0.001);
      expect(top.figuresScale * rest.figures).toBeLessThanOrEqual(top.figures + 0.001);
    }
  });

  it("changes a little at a time, with no jump in size or fading", () => {
    for (const scrollTop of every.slice(1)) {
      const [before, after] = [at(scrollTop - 1), at(scrollTop)];
      for (const key of Object.keys(after) as Array<keyof HomeCardTop>) {
        const most = key.endsWith("Scale") || key.endsWith("Fade") || key.startsWith("name");
        expect(Math.abs(after[key] - before[key])).toBeLessThan(most ? 0.03 : 1);
      }
    }
  });

  it("ends as the greeting and the view switch alone", () => {
    const top = at(end + 500);
    expect(top).toMatchObject({ date: 0, period: 0, figures: 0 });
    expect(top).toMatchObject({ dateFade: 0, periodFade: 0, figuresFade: 0 });
    expect(top.greeting).toBeGreaterThan(0);
    expect(top.switchHeight).toBe(rest.hasSwitch ? 32 : 0);
  });

  it("is whole before anything is scrolled, and past the top's bounce", () => {
    expect(at(0)).toMatchObject({ greetingScale: 1, figuresScale: 1, figuresFade: 1 });
    expect(at(0)).toMatchObject({ captionFade: 1, nameBelow: 1, nameBeside: 0 });
    expect(at(-40)).toEqual(at(0));
  });
});

describe("the name", () => {
  it("never shows twice as it moves up beside the greeting", () => {
    const collapse = homeCardCollapse(MANAGER);
    for (let scrollTop = 0; scrollTop <= collapse.end; scrollTop += 1) {
      const { nameBelow, nameBeside } = homeCardAt(collapse, scrollTop).top;
      expect(Math.min(nameBelow, nameBeside)).toBe(0);
    }
    expect(homeCardAt(collapse, collapse.end).top).toMatchObject({ nameBelow: 0, nameBeside: 1 });
  });

  it("stays where it is when it is already beside the greeting", () => {
    const collapse = homeCardCollapse(STAFF);
    expect(homeCardAt(collapse, collapse.end).top).toMatchObject({ nameBelow: 1, nameBeside: 0 });
  });

  it("fits the one line it ends on when it is long", () => {
    expect(
      homeCardCollapse({ ...MANAGER, oneLineWidth: 672 }).lastGreetingScale * 672,
    ).toBeLessThanOrEqual(336);
  });
});

describe("homeCardFiller", () => {
  const collapse = homeCardCollapse(MANAGER);

  it("adds nothing when the days fit, scroll a little, or scroll past the collapse", () => {
    expect(homeCardFiller(collapse, 0)).toBe(0);
    expect(homeCardFiller(collapse, 40)).toBe(0);
    expect(homeCardFiller(collapse, collapse.end + 1)).toBe(0);
  });

  it("lets a scroll that would end half faded finish", () => {
    const overflow = collapse.end * 0.6;
    expect(homeCardFiller(collapse, overflow)).toBe(collapse.end - overflow);
  });
});

describe("homeCardScrollFor", () => {
  const collapse = homeCardCollapse(MANAGER);
  const { end } = collapse;
  const viewHeight = 560;
  const whole = height(homeCardAt(collapse, 0).top);
  const last = height(homeCardAt(collapse, end).top);

  it("stays put for a row in view, half faded or not", () => {
    const row = { rowTop: whole + 6, rowBottom: whole + 60 };
    for (const scrollTop of [0, end * 0.6]) {
      expect(homeCardScrollFor({ collapse, ...row, scrollTop, viewHeight })).toBe(scrollTop);
    }
  });

  it("scrolls down only until a row below is whole", () => {
    const row = { rowTop: 540, rowBottom: 600 };
    expect(homeCardScrollFor({ collapse, ...row, scrollTop: 0, viewHeight })).toBe(600 + 12 - 560);
  });

  it("finishes the collapse rather than open half faded", () => {
    const rowBottom = viewHeight - 12 + end * 0.6;
    const row = { rowTop: rowBottom - 60, rowBottom };
    expect(homeCardScrollFor({ collapse, ...row, scrollTop: 0, viewHeight })).toBe(end);
  });

  it("brings back a row hidden under the shrunk top", () => {
    const scrollTop = end + 200;
    const row = { rowTop: scrollTop + 10, rowBottom: scrollTop + 70 };
    const next = homeCardScrollFor({ collapse, ...row, scrollTop, viewHeight });
    expect(row.rowTop).toBeGreaterThanOrEqual(next + last);
  });
});
