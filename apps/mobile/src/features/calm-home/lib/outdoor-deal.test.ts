import { describe, expect, it } from "vitest";
import { calmPicture, outdoorDeal } from "./picture";
import type { CalmScene } from "./scene";

const SCENES: CalmScene[] = ["other", "off", "pto", "vacation", "holiday"];
const TIMES = ["dawn", "day", "evening", "night"] as const;

describe("a holiday's calm picture", () => {
  it.each(SCENES.flatMap((scene) => TIMES.map((time) => [scene, time] as const)))(
    "is always outdoors, where the touch can show (%s, %s)",
    (scene, time) => {
      for (let deal = 0; deal < 8; deal += 1) {
        const shown = outdoorDeal(scene, "winter", time, deal, 14);
        expect(
          typeof calmPicture(scene, "winter", time, shown, false, 14).top,
          `deal ${deal}`,
        ).not.toBe("string");
      }
    },
  );
});
