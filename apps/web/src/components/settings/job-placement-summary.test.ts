import { describe, expect, it } from "vitest";
import {
  describePlaces,
  describePlacement,
  describeWho,
  hasGeneralJobTiming,
  summarizeGeneralJobTiming,
  withArticle,
} from "./job-placement-summary";

describe("describePlaces", () => {
  it("lists names, each once", () => {
    expect(describePlaces([{ name: "East" }, { name: "West" }, { name: "East" }])).toBe(
      "East, West",
    );
    expect(describePlaces([])).toBe("");
  });
});

describe("withArticle", () => {
  it("fits the word after it", () => {
    expect(withArticle("role")).toBe("a role");
    expect(withArticle("area")).toBe("an area");
  });
});

describe("describeWho", () => {
  const org = {
    roles: [
      { id: 1, name: "Supervisor" },
      { id: 2, name: "Mentor" },
      { id: 3, name: "Charge Nurse" },
    ],
    certifications: [
      { id: 7, name: "JLCSN" },
      { id: 8, name: "CN III" },
    ],
    roleNoun: "role",
    certificationNoun: "certification",
  };
  const who = (
    eligibleRoleIds: number[],
    requiredCertificationIds: number[],
    eligibilityMode: "and" | "or" = "or",
  ) => describeWho({ eligibleRoleIds, requiredCertificationIds, eligibilityMode }, org);

  it("says anyone when neither list asks for something", () => {
    expect(who([], [])).toBe("Anyone");
    expect(who([], [], "and")).toBe("Anyone");
  });

  it("names one list on its own, whichever rule is kept", () => {
    expect(who([1, 2, 3], [], "and")).toBe("Supervisor, Mentor or Charge Nurse");
    expect(who([], [7, 8], "and")).toBe("Anyone certified as JLCSN or CN III");
    expect(who([], [7])).toBe("Anyone certified as JLCSN");
  });

  it("tells either list from both", () => {
    expect(who([1], [7], "or")).toBe("Supervisor, or anyone certified as JLCSN");
    expect(who([1], [7], "and")).toBe("Supervisor, and certified as JLCSN");
  });

  it("says certified only for an organization that calls them certifications", () => {
    expect(
      describeWho(
        { eligibleRoleIds: [], requiredCertificationIds: [7], eligibilityMode: "or" },
        { ...org, certificationNoun: "license" },
      ),
    ).toBe("Anyone with JLCSN");
  });

  it("never says anyone for a job limited by something archived", () => {
    expect(who([99], [])).toBe("A role that was archived");
  });
});

describe("describePlacement", () => {
  const departments = [
    { id: 1, name: "Nursing" },
    { id: 2, name: "Visiting" },
  ];
  const areas = [
    { id: 1, name: "North", departmentId: 1 },
    { id: 2, name: "South", departmentId: 1 },
    { id: 3, name: "Visiting team", departmentId: 2 },
  ];
  const shifts = [
    { id: 10, name: "Day Shift" },
    { id: 11, name: "Night Shift" },
    { id: 12, name: "Day Shift" },
  ];
  const line = (
    departmentIds: number[],
    focusAreaIds: number[],
    applicableShiftIds: number[],
    onOffer = shifts,
  ) =>
    describePlacement({
      departments,
      areas,
      shifts: onOffer,
      chosen: { departmentIds, focusAreaIds, applicableShiftIds },
      nouns: { departments: "departments", areas: "wings" },
    });

  it("names every area, and every shift unless it is all of them", () => {
    expect(line([1], [1, 2], [10, 11, 12])).toBe("Nursing · North, South · All shifts");
    expect(line([1], [1, 2], [10, 12])).toBe("Nursing · North, South · Day Shift");
    expect(line([1], [1], [10], [shifts[0]])).toBe("Nursing · North · Day Shift");
  });

  it("doesn't repeat a department as its only area", () => {
    expect(line([2], [3], [10], [shifts[0]])).toBe("Visiting · Day Shift");
    expect(line([1, 2], [1, 3], [10, 11, 12])).toBe("All departments · North · All shifts");
  });

  it("stops at what is missing", () => {
    expect(line([], [], [])).toBe("Not set up yet");
    expect(line([1], [], [])).toBe("Nursing · No wings");
    expect(line([1], [1], [])).toBe("Nursing · North · No shifts");
  });
});

describe("summarizeGeneralJobTiming", () => {
  const none = {
    defaultStartTime: null,
    defaultEndTime: null,
    defaultDurationHours: null,
    defaultDurationMinutes: null,
  };

  it("shows a fixed time in 12-hour form", () => {
    expect(
      summarizeGeneralJobTiming({ ...none, defaultStartTime: "09:00", defaultEndTime: "17:00" }),
    ).toBe("9:00 AM - 5:00 PM");
  });

  it("shows a duration in hours and minutes", () => {
    expect(summarizeGeneralJobTiming({ ...none, defaultDurationHours: 8 })).toBe("8 hours");
    expect(summarizeGeneralJobTiming({ ...none, defaultDurationHours: 1 })).toBe("1 hour");
    expect(
      summarizeGeneralJobTiming({ ...none, defaultDurationHours: 3, defaultDurationMinutes: 30 }),
    ).toBe("3 hours 30 min");
    expect(summarizeGeneralJobTiming({ ...none, defaultDurationMinutes: 45 })).toBe("45 min");
  });

  it("says no set hours when neither is set, or a time is half entered", () => {
    expect(summarizeGeneralJobTiming(none)).toBe("No set hours");
    expect(summarizeGeneralJobTiming({ ...none, defaultStartTime: "09:00" })).toBe("No set hours");
    expect(summarizeGeneralJobTiming({ ...none, defaultDurationHours: 0 })).toBe("No set hours");
  });
});

describe("hasGeneralJobTiming", () => {
  const none = {
    defaultStartTime: null,
    defaultEndTime: null,
    defaultDurationHours: null,
    defaultDurationMinutes: null,
  };

  it("accepts a full start and end time", () => {
    expect(
      hasGeneralJobTiming({ ...none, defaultStartTime: "09:00", defaultEndTime: "17:00" }),
    ).toBe(true);
  });

  it("accepts a duration above zero", () => {
    expect(hasGeneralJobTiming({ ...none, defaultDurationHours: 8 })).toBe(true);
    expect(hasGeneralJobTiming({ ...none, defaultDurationMinutes: 30 })).toBe(true);
  });

  it("rejects no timing, a half-entered time and a zero duration", () => {
    expect(hasGeneralJobTiming(none)).toBe(false);
    expect(hasGeneralJobTiming({ ...none, defaultEndTime: "17:00" })).toBe(false);
    expect(
      hasGeneralJobTiming({ ...none, defaultDurationHours: 0, defaultDurationMinutes: 0 }),
    ).toBe(false);
  });
});
