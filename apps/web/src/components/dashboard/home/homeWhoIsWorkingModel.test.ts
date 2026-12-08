import { describe, expect, it } from "vitest";
import type { HomeCardItem } from "./homeShiftCardModel";
import { homeDayWord, whoIsWorking } from "./homeWhoIsWorkingModel";

function item(
  employeeId: string,
  dateKey: string,
  extra: Partial<HomeCardItem> = {},
): HomeCardItem {
  return {
    key: `${employeeId}:${dateKey}:${extra.isAbsence ? "a" : "s"}`,
    employeeId,
    employeeName: employeeId.toUpperCase(),
    dateKey,
    isAbsence: false,
    isDeletedHistory: false,
    ...extra,
  } as HomeCardItem;
}

describe("whoIsWorking", () => {
  it("lists everyone else with a worked shift in the span once, by name", () => {
    const people = whoIsWorking(
      [
        item("zoe", "2026-12-08"),
        item("ana", "2026-12-08"),
        item("ana", "2026-12-09"),
        item("me", "2026-12-08"),
        item("off", "2026-12-08", { isAbsence: true }),
        item("gone", "2026-12-08", { isDeletedHistory: true }),
        item("later", "2026-12-10"),
      ],
      "2026-12-08",
      "2026-12-09",
      "me",
    );
    expect(people.map((person) => person.key)).toEqual(["ana", "zoe"]);
  });
});

describe("homeDayWord", () => {
  it("says today, else the weekday", () => {
    expect(homeDayWord("2026-12-08", "2026-12-08")).toBe("today");
    expect(homeDayWord("2026-12-09", "2026-12-08")).toBe("Wednesday");
  });
});
