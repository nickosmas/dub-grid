import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

let SplitShiftSegmentList: (typeof import("./SplitShift"))["SplitShiftSegmentList"];

beforeAll(async () => {
  ({ SplitShiftSegmentList } = await import("./SplitShift"));
});

const segments = [
  { shiftId: 1, shiftName: "Day Shift", jobName: "Nurse" },
  { shiftId: 2, shiftName: "Evening Shift", jobName: "Lead" },
] as MobileScheduleEntrySegment[];

describe("SplitShiftSegmentList", () => {
  it.each(["hero", "detail", "supporting"] as const)(
    "puts each job on its shift name's own row (%s)",
    (variant) => {
      render(
        <SplitShiftSegmentList
          renderSegmentChip={(segment) => <span>{segment.jobName}</span>}
          segments={segments}
          variant={variant}
        />,
      );

      for (const { shiftName, jobName } of segments) {
        expect(screen.getByText(shiftName!).parentElement).toContainElement(
          screen.getByText(jobName!),
        );
      }
    },
  );
});
