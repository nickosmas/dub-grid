import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InsideSheetContext } from "../layout/insideSheet";
import { mobileColors } from "./tokens";
import { useCardSurface } from "./useCardSurface";

function read(insideSheet: boolean) {
  let surface: ReturnType<typeof useCardSurface> | undefined;
  function Probe() {
    surface = useCardSurface();
    return null;
  }
  render(
    <InsideSheetContext.Provider value={insideSheet}>
      <Probe />
    </InsideSheetContext.Provider>,
  );
  return surface!;
}

describe("useCardSurface", () => {
  it("lifts a card by its shadow on a page", () => {
    const card = read(false);
    expect(card.boxShadow?.length).toBeGreaterThan(0);
    expect(card.borderWidth).toBeUndefined();
  });

  it("outlines a white card in a sheet, with no shadow", () => {
    const card = read(true);
    expect(card.backgroundColor).toBe(mobileColors.surface);
    expect(card.borderColor).toBe(mobileColors.border);
    expect(card.borderWidth).toBe(1);
    expect(card.boxShadow).toBeUndefined();
    expect(card.shadowOpacity).toBeUndefined();
    expect(card.elevation).toBeUndefined();
  });
});
