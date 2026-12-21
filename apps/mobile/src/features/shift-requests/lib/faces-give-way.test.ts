import { describe, expect, it } from "vitest";
import { facesGiveWay } from "./faces-give-way";

describe("facesGiveWay", () => {
  it("never moves the line while a face still shows", () => {
    for (let step = 0; step <= 100; step += 1) {
      const { opacity, space } = facesGiveWay(step / 100);
      if (opacity > 0) expect(space).toBe(1);
    }
  });

  it("starts in place and ends with the space given over", () => {
    expect(facesGiveWay(0)).toEqual({ opacity: 1, space: 1 });
    expect(facesGiveWay(1)).toEqual({ opacity: 0, space: 0 });
  });
});
