import { describe, expect, it } from "vitest";
import {
  describeQualificationGap,
  qualificationGapHint,
  type QualificationGap,
  type QualificationWords,
} from "./qualification-gap";

const words: QualificationWords = {
  shiftName: "Day Shift",
  jobName: "Supervising",
  areaNames: new Map([[1, "North Wing"]]),
  roleNames: new Map([
    [10, "Supervisor"],
    [11, "Mentor"],
  ]),
  certificationNames: new Map([
    [20, "JLCSN"],
    [21, "Staff"],
    [22, "CSN IV"],
  ]),
  labels: { role: "Roles", certification: "Certifications", focusArea: "Wings" },
};
const gap = (over: Partial<QualificationGap>): QualificationGap => ({
  areaId: null,
  roleIds: [],
  certificationIds: [],
  either: false,
  ...over,
});
const jane = { firstName: "Jane" };

describe("describeQualificationGap", () => {
  it("names the job as a job, whatever the organization calls it", () => {
    expect(
      describeQualificationGap(
        gap({ roleIds: [10], certificationIds: [20, 21, 22], either: true }),
        words,
        jane,
      ),
    ).toEqual({
      title: "Jane isn't qualified for the Supervising job.",
      description: "It requires the role Supervisor or a certification (JLCSN, Staff or CSN IV).",
    });
  });

  it("says both when a job needs the role and the certification", () => {
    expect(
      describeQualificationGap(gap({ roleIds: [10, 11], certificationIds: [20] }), words, jane)
        .description,
    ).toBe("It requires a role (Supervisor or Mentor) and the certification JLCSN.");
  });

  it("names the shift when it has no job of its own", () => {
    const shiftOnly = { ...words, jobName: null };
    expect(describeQualificationGap(gap({ certificationIds: [20] }), shiftOnly, jane).title).toBe(
      "Jane isn't qualified for Day Shift.",
    );
    expect(qualificationGapHint(gap({ certificationIds: [20] }), shiftOnly)).toBe(
      "Not qualified for this shift",
    );
  });

  it("leads with the schedule area, then what the job also needs", () => {
    expect(describeQualificationGap(gap({ areaId: 1 }), words, jane)).toEqual({
      title: "Jane isn't assigned to North Wing.",
      description: "Day Shift is in North Wing.",
    });
    expect(
      describeQualificationGap(gap({ areaId: 1, roleIds: [10] }), words, jane).description,
    ).toBe("Day Shift is in North Wing. The Supervising job also requires the role Supervisor.");
    expect(qualificationGapHint(gap({ areaId: 1 }), words)).toBe("Not assigned to North Wing");
  });

  it("uses the organization's own words, and a plain one for a name it can't find", () => {
    const licensed = {
      ...words,
      labels: { role: "Titles", certification: "Licenses", focusArea: "Units" },
    };
    expect(
      describeQualificationGap(gap({ certificationIds: [20, 21] }), licensed, jane).description,
    ).toBe("It requires a license (JLCSN or Staff).");
    expect(describeQualificationGap(gap({ roleIds: [99] }), licensed, jane).description).toBe(
      "It requires a title.",
    );
    expect(describeQualificationGap(gap({ areaId: 9 }), licensed, jane).title).toBe(
      "Jane isn't assigned to this unit.",
    );
  });

  it("speaks to the viewer as you", () => {
    expect(
      describeQualificationGap(gap({ roleIds: [10] }), words, { firstName: "Jane", isSelf: true })
        .title,
    ).toBe("You aren't qualified for the Supervising job.");
  });
});
