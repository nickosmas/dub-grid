import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let deal = 0;
vi.mock("./useCalmDeal", () => ({ useCalmDeal: () => deal }));
vi.mock("../../../shared/providers/ThemeModeProvider", () => ({ useIsDarkMode: () => false }));

import { calmPicture } from "../lib/picture";
import { useCalmSky } from "./useCalmSky";

describe("useCalmSky", () => {
  it("gives a page that redraws its picture to fit the same picture, outdoors on a holiday", () => {
    for (deal = 0; deal < 16; deal += 1) {
      const { result, unmount } = renderHook(() =>
        useCalmSky({
          scene: "off",
          holiday: true,
          now: new Date("2026-12-21T06:30:00Z"),
          timeZone: "America/Los_Angeles",
          todayDate: "2026-12-20",
          currentTime: "22:30",
        }),
      );
      const sky = result.current;
      const redrawn = calmPicture(
        sky.scene,
        sky.season,
        sky.time,
        sky.pictureDeal,
        sky.bare,
        sky.moon,
        600,
      );
      expect(redrawn.name).toBe(sky.art.name);
      expect(typeof redrawn.top, redrawn.name).not.toBe("string");
      unmount();
    }
  });
});
