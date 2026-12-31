import { describe, expect, it } from "vitest";
import { wasChangedAfterAdded } from "./last-change";

const createdAt = "2026-12-31T01:24:00.000000+00:00";
const publishedAt = "2026-12-31T01:25:10.123456+00:00";

describe("wasChangedAfterAdded", () => {
  it("doesn't count the publish that put the day out", () => {
    expect(wasChangedAfterAdded({ createdAt, updatedAt: publishedAt }, [{ publishedAt }])).toBe(
      false,
    );
  });

  it("doesn't count an earlier publish once the period is published again", () => {
    const later = { publishedAt: "2026-12-31T03:00:00+00:00" };
    expect(
      wasChangedAfterAdded({ createdAt, updatedAt: publishedAt }, [later, { publishedAt }]),
    ).toBe(false);
  });

  it("counts an edit made before or after a publish", () => {
    for (const updatedAt of ["2026-12-31T01:24:40+00:00", "2026-12-31T02:00:00+00:00"]) {
      expect(wasChangedAfterAdded({ createdAt, updatedAt }, [{ publishedAt }])).toBe(true);
    }
  });

  it("doesn't count the save that added it", () => {
    expect(wasChangedAfterAdded({ createdAt, updatedAt: "2026-12-31T01:24:03+00:00" }, [])).toBe(
      false,
    );
    expect(wasChangedAfterAdded({ createdAt, updatedAt: null }, [])).toBe(false);
  });
});
