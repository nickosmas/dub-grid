import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describeShiftChange, type ShiftChangeDayInput } from "@dubgrid/schedule-core";
import ScheduleChangesNotice from "./ScheduleChangesNotice";

const fetchScheduleChanges = vi.fn();
const markScheduleChangesSeen = vi.fn();
vi.mock("@/features/schedule/client/api", () => ({
  fetchScheduleChanges: (...args: unknown[]) => fetchScheduleChanges(...args),
  markScheduleChangesSeen: (...args: unknown[]) => markScheduleChangesSeen(...args),
}));

const shift = (name: string, start: string, end: string, jobName = "Caregiver") => ({
  kind: "shift" as const,
  key: name,
  shiftName: name,
  jobName,
  focusAreaName: "North",
  start,
  end,
});
const day = (...items: ReturnType<typeof shift>[]): ShiftChangeDayInput => ({ items });

function entry(
  date: string,
  kind: "new" | "modified" | "deleted",
  before: ShiftChangeDayInput,
  after: ShiftChangeDayInput,
  { hidden = false }: { hidden?: boolean } = {},
): MobileScheduleEntry {
  return {
    employeeId: 7,
    date,
    shiftName: "Day Shift",
    startTime: "07:00:00",
    endTime: "15:00:00",
    publishedAt: "2026-12-05T18:00:00.000Z",
    publishedByName: "Maria Lopez",
    change: {
      kind,
      previousPresentation: null,
      publishedAt: "2026-12-05T18:00:00.000Z",
      publishedByName: "Maria Lopez",
      shiftChange: hidden ? null : describeShiftChange(before, after, { date }),
      fields: null,
    },
  } as unknown as MobileScheduleEntry;
}

function renderNotice() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ScheduleChangesNotice orgId="org-1" timeZone="America/Los_Angeles" />
    </QueryClientProvider>,
  );
}

describe("ScheduleChangesNotice", () => {
  beforeEach(() => {
    fetchScheduleChanges.mockReset();
    markScheduleChangesSeen.mockReset().mockResolvedValue({ seenAt: "2026-12-05T18:00:00.000Z" });
  });

  it("opens What changed as Before and After for each day, with no Was lines", async () => {
    fetchScheduleChanges.mockResolvedValue({
      seenAt: "2026-12-01T00:00:00.000Z",
      entries: [
        entry(
          "2026-12-08",
          "modified",
          day(shift("Evening Shift", "15:00", "23:00")),
          day(shift("Day Shift", "07:00", "15:00")),
        ),
        entry("2026-12-09", "new", day(), day(shift("Day Shift", "07:00", "15:00"))),
      ],
    });
    renderNotice();

    fireEvent.click(await screen.findByRole("button", { name: "See what changed" }));
    const days = screen.getAllByTestId("schedule-change-day");
    expect(days).toHaveLength(2);
    expect(within(days[0]).getByText("Before")).toBeInTheDocument();
    expect(within(days[0]).getByText("After")).toBeInTheDocument();
    expect(within(days[1]).getByText("New")).toBeInTheDocument();
    expect(screen.queryByText(/^Was /)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(markScheduleChangesSeen).toHaveBeenCalledWith({
        orgId: "org-1",
        through: "2026-12-05T18:00:00.000Z",
      }),
    );
  });

  it("says only what happened when the organization hides what a shift was", async () => {
    fetchScheduleChanges.mockResolvedValue({
      seenAt: "2026-12-01T00:00:00.000Z",
      entries: [
        entry(
          "2026-12-08",
          "modified",
          day(shift("Evening Shift", "15:00", "23:00")),
          day(shift("Day Shift", "07:00", "15:00")),
          { hidden: true },
        ),
      ],
    });
    renderNotice();

    fireEvent.click(await screen.findByRole("button", { name: "See what changed" }));
    const changed = screen.getByTestId("schedule-change-day");
    expect(within(changed).getByText("Changed")).toBeInTheDocument();
    expect(within(changed).queryByText("Before")).not.toBeInTheDocument();
    expect(within(changed).queryByText("Evening Shift")).not.toBeInTheDocument();
  });
});
