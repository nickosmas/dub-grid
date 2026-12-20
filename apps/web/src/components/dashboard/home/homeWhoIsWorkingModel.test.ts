import { describe, expect, it } from "vitest";
import type { HomeCardItem } from "./homeShiftCardModel";
import { homeDayWord, whoIsWorking, workingFacesLabel } from "./homeWhoIsWorkingModel";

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

describe("workingFacesLabel", () => {
  const people = ["Ana", "Sam", "Lee", "Kim", "Jo"].map((name) => ({ name }));
  it("names the faces shown and counts the rest", () => {
    expect(workingFacesLabel(people, 3)).toBe("Ana, Sam, Lee and 2 more");
  });
  it("joins a short list plainly", () => {
    expect(workingFacesLabel(people.slice(0, 1), 3)).toBe("Ana");
    expect(workingFacesLabel(people.slice(0, 2), 3)).toBe("Ana and Sam");
    expect(workingFacesLabel(people.slice(0, 3), 3)).toBe("Ana, Sam and Lee");
  });
});
