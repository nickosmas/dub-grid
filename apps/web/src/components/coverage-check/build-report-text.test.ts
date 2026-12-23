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
  it("gives one reason in one sentence", () => {
    expect(report(["only"])).toBe(
      "Ana Crawford got 1 shift as the only qualified person available.",
    );
    expect(report(["only", "only"])).toBe(
      "Ana Crawford got 2 shifts as the only qualified person available.",
    );
  });

  it("counts the shifts behind each reason when there are several", () => {
    expect(report(["hours", "only", "only"])).toBe(
      "Ana Crawford got 3 shifts (1 for having fewer hours than the next choice, 2 as the only qualified person available).",
    );
  });

  it("speaks to the viewer as you", () => {
    expect(report(["preference"], "You")).toBe(
      "You got 1 shift as the better match for your preferences.",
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
  ] as const)("gives %s in one sentence", (reason) => {
    expect(report([reason])).toMatch(/^Ana Crawford got 1 shift (as|for|to|because) [^.]+\.$/);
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
