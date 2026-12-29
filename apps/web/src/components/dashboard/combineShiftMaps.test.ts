import { describe, expect, it } from "vitest";
import type { ShiftMap } from "@/types";
import { combineShiftMaps } from "./dashboardQueries";

const loaded = (key: string) => ({
  data: { [key]: {} } as unknown as ShiftMap,
  isPending: false,
  isError: false,
});
const failed = { data: undefined, isPending: false, isError: true };

describe("combineShiftMaps (F-305)", () => {
  it("says a load failed rather than passing for an empty week", () => {
    expect(combineShiftMaps([failed])).toMatchObject({ data: undefined, hasFailed: true });
    expect(combineShiftMaps([loaded("a"), failed]).hasFailed).toBe(true);
  });

  it("keeps the shifts already loaded when only a refresh failed", () => {
    const refreshFailed = { ...loaded("a"), isError: true };
    expect(combineShiftMaps([refreshFailed])).toEqual({
      data: refreshFailed.data,
      isPending: false,
      hasFailed: false,
    });
  });

  it("joins the windows", () => {
    expect(Object.keys(combineShiftMaps([loaded("a"), loaded("b")]).data ?? {})).toEqual([
      "a",
      "b",
    ]);
  });
});
