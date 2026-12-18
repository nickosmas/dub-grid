import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

const routerPush = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-router", () => ({ router: { push: routerPush } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("../../../shared/lib/haptics", () => ({
  hapticSelection: vi.fn(),
  hapticImpact: vi.fn(),
}));

let NeedsRequestRow: (typeof import("./TeamRows"))["NeedsRequestRow"];
let ShortShiftRow: (typeof import("./TeamRows"))["ShortShiftRow"];
let CoverageAreaCard: (typeof import("./CoverageAreaCard"))["CoverageAreaCard"];
let TeamHoursList: (typeof import("./TeamCards"))["TeamHoursList"];
let TeamHoursCard: (typeof import("./TeamCards"))["TeamHoursCard"];

beforeAll(async () => {
  ({ NeedsRequestRow, ShortShiftRow } = await import("./TeamRows"));
  ({ CoverageAreaCard } = await import("./CoverageAreaCard"));
  ({ TeamHoursList, TeamHoursCard } = await import("./TeamCards"));
});

beforeEach(() => {
  routerPush.mockReset();
});

// Every Team row that has somewhere to go, goes there itself, so the card and
// the full screen behind it land in the same place.
describe("Team row drill-ins", () => {
  it("opens a request waiting on you on its request page", () => {
    render(
      <NeedsRequestRow
        request={
          {
            id: "req-1",
            type: "swap",
            requesterName: "Alex Kim",
            targetName: "Dana Brooks",
            requesterShiftDate: "2026-04-16",
            requesterPresentation: { label: "D", shiftName: "Day Shift", focusAreaName: "ICU" },
          } as never
        }
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Swap · Alex Kim and Dana Brooks, Thu, Apr 16 · Day Shift · ICU",
      }),
    );

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/requests/[id]",
      params: { id: "req-1" },
    });
  });

  it("names a short shift's day, times and area, and opens it", () => {
    const onPress = vi.fn();
    render(
      <ShortShiftRow
        shift={
          {
            id: "open-1",
            date: "2026-12-15",
            focusAreaId: 2,
            focusAreaName: "ICU",
            needed: 2,
            presentation: {
              label: "N",
              shiftName: "Night Shift",
              startTime: "23:00",
              endTime: "07:00",
            },
          } as never
        }
        todayDate="2026-12-14"
        onPress={onPress}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Tue 15, Night Shift, Tue 11:00 PM - Wed 7:00 AM · ICU, 2 needed",
      }),
    );
    expect(screen.getByText("Tomorrow")).toBeInTheDocument();
    expect(onPress).toHaveBeenCalled();
  });

  it("opens an area on the team schedule for that area", () => {
    render(
      <CoverageAreaCard
        section={
          {
            focusAreaId: 3,
            focusAreaName: "Memory Care",
            filledTotal: 8,
            requiredTotal: 8,
            openSlots: 0,
            pct: 100,
            daily: [],
          } as never
        }
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Memory Care, Fully staffed" }));

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/team",
      params: { focusAreaId: "3" },
    });
  });

  it("opens an area on its first short day, and marks each day", () => {
    render(
      <CoverageAreaCard
        section={
          {
            focusAreaId: 3,
            focusAreaName: "Memory Care",
            filledTotal: 3,
            requiredTotal: 5,
            openSlots: 2,
            pct: 60,
            daily: [
              { dateKey: "2026-11-22", filledCount: 2, requiredCount: 2, status: "green" },
              { dateKey: "2026-11-23", filledCount: 1, requiredCount: 3, status: "red" },
              { dateKey: "2026-11-24", filledCount: 0, requiredCount: 0, status: "none" },
            ],
          } as never
        }
      />,
    );

    expect(screen.getByLabelText("S, 2 of 2 scheduled")).toHaveTextContent("2/2");
    expect(screen.getByLabelText("M, 1 of 3 scheduled, 2 short")).toHaveTextContent("1/3");
    expect(screen.getByLabelText("T, nobody needed")).toHaveTextContent("-");
    fireEvent.click(screen.getByRole("button", { name: "Memory Care, 2 short" }));

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/team",
      params: { focusAreaId: "3", date: "2026-11-23" },
    });
  });

  it("opens a person's hours on that person", () => {
    render(
      <TeamHoursList
        rows={[
          {
            employeeId: "emp-9",
            employeeName: "Chris Hall",
            totalHours: 46,
            daysWorked: 6,
            dailyHours: [8, 8, 8, 8, 8, 6, 0],
            dailyWorked: [],
          },
        ]}
        weekStart="2026-12-13"
        todayDate="2026-12-15"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Chris Hall, 46 hours, 6 days, past a limit, Sun 8 hours, Mon 8 hours, Tue 8 hours, Wed 8 hours, Thu 8 hours, Fri 6 hours, past 5 days",
      }),
    );

    expect(routerPush).toHaveBeenCalledWith({ pathname: "/person/[id]", params: { id: "emp-9" } });
  });
});

// A card holding rows back says how many it shows out of how many, so nobody
// takes the preview for the whole list (owner, 2026-12-16).
describe("Team card count", () => {
  const person = (i: number, totalHours: number) => ({
    employeeId: `emp-${i}`,
    employeeName: `Person ${i}`,
    totalHours,
    daysWorked: totalHours > 0 ? 5 : 0,
    dailyHours: totalHours > 0 ? [0, 8, 8, 8, 8, 8, 0] : [0, 0, 0, 0, 0, 0, 0],
    dailyWorked: [],
  });

  it("counts the busiest people out of everyone working, and opens the rest", () => {
    const onSeeAll = vi.fn();
    render(
      <TeamHoursCard
        teamHours={[1, 2, 3, 4, 5, 6, 7].map((i) => person(i, 40)).concat([person(8, 0)])}
        weekTitle="Next week"
        weekStart="2026-12-20"
        todayDate="2026-12-16"
        onSeeAll={onSeeAll}
      />,
    );

    // The person at 0 hours isn't working, so isn't counted.
    expect(screen.getByText("5 of 7")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See all: Hours next week" }));
    expect(onSeeAll).toHaveBeenCalledTimes(1);
  });

  it("has no count or way in when the card already holds everyone", () => {
    render(
      <TeamHoursCard
        teamHours={[1, 2, 3].map((i) => person(i, 40))}
        weekTitle="Next week"
        weekStart="2026-12-20"
        todayDate="2026-12-16"
        onSeeAll={vi.fn()}
      />,
    );

    expect(screen.queryByText("3 of 3")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "See all: Hours next week" }),
    ).not.toBeInTheDocument();
  });
});
