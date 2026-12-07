import { describe, expect, it } from "vitest";

import { ARROW_HEIGHT, ARROW_WIDTH, popupArrowStyle } from "@/components/ui/popup-arrow";

describe("ui/popup-arrow", () => {
  it("stands outside the card's edge on whichever side the card opens", () => {
    expect(popupArrowStyle({ side: "bottom", uncentered: false })).toMatchObject({
      top: -ARROW_HEIGHT,
    });
    expect(popupArrowStyle({ side: "top", uncentered: false })).toMatchObject({
      bottom: -ARROW_HEIGHT,
      transform: "rotate(180deg)",
    });
    expect(popupArrowStyle({ side: "right", uncentered: false })).toMatchObject({
      left: -ARROW_HEIGHT,
      transform: "rotate(-90deg)",
    });
    expect(popupArrowStyle({ side: "inline-start", uncentered: false })).toMatchObject({
      right: -ARROW_HEIGHT,
      transform: "rotate(90deg)",
    });
  });

  it("is square, so it centers the same on every side", () => {
    const style = popupArrowStyle({ side: "left", uncentered: false });
    expect(style.width).toBe(ARROW_WIDTH);
    expect(style.height).toBe(ARROW_WIDTH);
  });

  it("hides when it can't point at the middle of what opened it", () => {
    expect(popupArrowStyle({ side: "top", uncentered: true }).display).toBe("none");
  });
});
