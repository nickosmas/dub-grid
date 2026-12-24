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
  it("lifts a white card by its shadow on a page", () => {
    const { cardColors, cardLift } = read(false);
    expect(cardColors.surface).toBe(mobileColors.surface);
    expect(cardLift.boxShadow?.length).toBeGreaterThan(0);
  });

  it("draws a flat gray card in a sheet", () => {
    const { cardColors, cardLift } = read(true);
    expect(cardColors.surface).toBe(mobileColors.sheetCardBg);
    expect(cardLift.boxShadow ?? []).toHaveLength(0);
    expect(cardLift.shadowOpacity).toBe(0);
    expect(cardLift.elevation).toBe(0);
  });
});
