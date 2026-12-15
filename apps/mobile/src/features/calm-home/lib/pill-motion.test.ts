import { describe, expect, it } from "vitest";
import { PILL_GROW_FROM, pillStart } from "./pill-motion";

describe("the opened week grows out of the pill", () => {
  it("starts at the pill's top, a little smaller and unseen", () => {
    expect(pillStart(780, 300)).toEqual({ translateY: 480, scale: PILL_GROW_FROM, opacity: 0 });
  });

  it("starts smaller than it ends", () => {
    expect(PILL_GROW_FROM).toBeLessThan(1);
  });
});
