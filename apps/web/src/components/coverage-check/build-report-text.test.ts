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
  it("says what was assigned, then why", () => {
    expect(report(["only"])).toBe(
      "Ana Crawford assigned one shift. Only qualified person available.",
    );
    expect(report(["only", "only"])).toBe(
      "Ana Crawford assigned two shifts. Only qualified person available.",
    );
  });

  it("counts the shifts nobody else could take", () => {
    expect(report(["hours", "only", "only"])).toBe(
      "Ana Crawford assigned three shifts. Only qualified person available for two.",
    );
  });

  it("speaks to the viewer as you", () => {
    expect(report(["preference"], "You")).toBe("You were assigned one shift.");
  });

  it.each(["daysOff", "preference", "weekends", "nights", "hours", "tie", "weekDays"] as const)(
    "leaves out the routine reason %s",
    (reason) => {
      expect(report([reason])).toBe("Ana Crawford assigned one shift.");
    },
  );
});

describe("joinWords", () => {
  it("parts dates, which hold commas, with semicolons", () => {
    expect(joinWords(["a", "b", "c"])).toBe("a, b and c");
    expect(joinWords(["Mon, Oct 26", "Tue, Oct 27", "Wed, Oct 28"])).toBe(
      "Mon, Oct 26; Tue, Oct 27 and Wed, Oct 28",
    );
  });
});
