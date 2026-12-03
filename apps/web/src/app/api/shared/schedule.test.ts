import { describe, expect, it } from "vitest";
import type { AssignmentContext } from "@/lib/server/schedule-context";
import { assignmentLabelMapFrom } from "./schedule";

describe("assignmentLabelMapFrom", () => {
  it("names each assignment by its label, or its name when it has none", () => {
    const context = {
      assignments: [
        { id: 1, label: "D", name: "Day Shift" },
        { id: 2, label: "", name: "Evening Shift" },
      ],
    } as unknown as AssignmentContext;

    expect(assignmentLabelMapFrom(context)).toEqual(
      new Map([
        [1, "D"],
        [2, "Evening Shift"],
      ]),
    );
  });
});
