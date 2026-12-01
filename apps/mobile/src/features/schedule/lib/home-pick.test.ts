import { describe, expect, it } from "vitest";
import { requestHomePick, takeHomePick } from "./home-pick";

describe("home pick", () => {
  it("hands a pick over once", () => {
    requestHomePick({ employeeId: "e1", date: "2026-10-27" });
    expect(takeHomePick()).toEqual({ employeeId: "e1", date: "2026-10-27" });
    expect(takeHomePick()).toBeNull();
  });

  it("keeps only the latest pick", () => {
    requestHomePick({ employeeId: "e1", date: "2026-10-27" });
    requestHomePick({ employeeId: "e1", date: "2026-10-28" });
    expect(takeHomePick()).toEqual({ employeeId: "e1", date: "2026-10-28" });
  });
});
