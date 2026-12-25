import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let deal = 0;
vi.mock("./useCalmDeal", () => ({ useCalmDeal: () => deal }));
vi.mock("../../../shared/providers/ThemeModeProvider", () => ({ useIsDarkMode: () => false }));

import { useCalmSky } from "./useCalmSky";

const page = {
  scene: "off",
  now: new Date("2026-12-21T06:30:00Z"),
  timeZone: "America/Los_Angeles",
  todayDate: "2026-12-20",
  currentTime: "22:30",
} as const;
const skyOn = (props: Partial<Parameters<typeof useCalmSky>[0]> = {}) => {
  const { result, unmount } = renderHook(() => useCalmSky({ ...page, ...props }));
  const sky = result.current;
  unmount();
  return sky;
};

describe("useCalmSky", () => {
  it("gives a page that redraws its picture to fit the same picture", () => {
    for (deal = 0; deal < 16; deal += 1) {
      const sky = skyOn();
      expect(sky.draw(600).name).toBe(sky.art.name);
    }
  });

  it("stands a holiday's own scene behind it, Christmas's through late December", () => {
    expect(skyOn({ holiday: "halloween" }).art.name).toBe("A haunted house");
    expect(skyOn({ holiday: "holidays" }).art.name).toBe(skyOn({ holiday: "christmas" }).art.name);
    expect(skyOn({ holiday: "leap_day" }).art.name).toBe(skyOn().art.name);
  });

  it("shows the year that begins, from either side of New Year's", () => {
    const digits = (date: string) =>
      skyOn({ holiday: "new_years_day", todayDate: date, seasonDate: date }).art.markup.replace(
        /id="h\d+"|#h\d+|[ms]h\d+/g,
        "",
      );
    expect(digits("2026-12-31").match(/data-stands.*/)?.[0]).toBe(
      digits("2027-01-01").match(/data-stands.*/)?.[0],
    );
  });
});
