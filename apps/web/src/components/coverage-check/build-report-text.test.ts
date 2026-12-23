import { describe, expect, it } from "vitest";
import type { CoverageBuildPreview, CoverageFairChoice } from "@dubgrid/schedule-core";
import { buildReportPeople, joinWords } from "./build-report-text";

function report(reasons: CoverageFairChoice["reason"][], name = "Ana Crawford"): string {
  const preview = {
    recurringPeople: [],
    daysOff: [],
    blankDays: [],
    fixes: reasons.map((_, index) => ({ id: `${index}`, kind: "assign", employeeId: "ana" })),
    choices: reasons.map((reason, index) => ({ suggestionId: `${index}`, reason })),
  } as unknown as CoverageBuildPreview;
  const [row] = buildReportPeople(preview, { personName: () => name });
  return `${row.name} ${row.detail}`;
}

describe("buildReportPeople", () => {
  it("says someone was the only person available", () => {
    expect(report(["only"])).toBe(
      "Ana Crawford was given 1 shift. They were the only qualified person available for this shift.",
    );
    expect(report(["only", "only"])).toContain("available for both shifts.");
    expect(report(["only", "only", "only"])).toContain("available for all 3 shifts.");
  });

  it("speaks to the viewer as you", () => {
    expect(report(["hours"], "You")).toBe(
      "You were given 1 shift. You got this shift because you had fewer hours than the next best choice.",
    );
  });

  it.each([
    "only",
    "daysOff",
    "preference",
    "weekends",
    "nights",
    "hours",
    "tie",
    "weekDays",
    "moved",
  ] as const)("gives %s as a full sentence", (reason) => {
    expect(report([reason])).toMatch(/^Ana Crawford was given 1 shift\. They (got|were) .+\.$/);
  });
});

describe("joinWords", () => {
  it("parts dates, which hold commas, with semicolons", () => {
    expect(joinWords(["a", "b", "c"])).toBe("a, b and c");
    expect(joinWords(["Mon, Oct 26", "Tue, Oct 27", "Wed, Oct 28"])).toBe(
      "Mon, Oct 26; Tue, Oct 27 and Wed, Oct 28",
    );
  });
});
