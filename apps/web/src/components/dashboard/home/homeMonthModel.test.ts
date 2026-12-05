import { describe, expect, it } from "vitest";
import {
  buildHomeMonthLegend,
  buildHomeMonthWeeks,
  monthDateKeys,
  monthGridWeeks,
  monthName,
  type HomeMonthItem,
} from "./homeMonthModel";

let seq = 0;
function item(dateKey: string, overrides: Partial<HomeMonthItem> = {}): HomeMonthItem {
  seq += 1;
  return {
    key: `k${seq}`,
    dateKey,
    isAbsence: false,
    absenceTypeId: null,
    title: "Day Shift",
    startTime: "07:00",
    endTime: "15:00",
    sortTime: overrides.startTime ?? "07:00",
    focusAreaName: "East Wing",
    fill: "#A3C5FB",
    ink: "#173D75",
    isDeletedHistory: false,
    changeKind: null,
    ...overrides,
  };
}
const vacation = (dateKey: string) =>
  item(dateKey, {
    title: "VAC",
    isAbsence: true,
    absenceTypeId: 5,
    startTime: null,
    endTime: null,
    focusAreaName: null,
    fill: "#87EACB",
  });
const names = new Map([[5, "Vacation"]]);

describe("month dates", () => {
  it("covers December 2026 in five Sunday weeks", () => {
    expect(monthDateKeys("2026-12-15")).toHaveLength(31);
    const weeks = monthGridWeeks("2026-12-15");
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe("2026-11-29");
    expect(weeks[4][6]).toBe("2027-01-02");
    expect(monthName("2026-12-15")).toBe("December");
  });

  it("covers a month that needs six weeks", () => {
    expect(monthGridWeeks("2026-08-01")).toHaveLength(6);
  });
});

describe("buildHomeMonthWeeks", () => {
  it("labels the first, today and outside days, and lists each day's shifts in time order", () => {
    const weeks = buildHomeMonthWeeks({
      monthKey: "2026-12-01",
      todayKey: "2026-12-02",
      items: [
        item("2026-11-30"),
        item("2026-12-02", {
          title: "Evening Shift",
          startTime: "15:00",
          endTime: "23:00",
          changeKind: "modified",
        }),
        item("2026-12-02"),
        item("2026-12-03", { isDeletedHistory: true }),
      ],
      absenceNameById: names,
    });
    const [first] = weeks;
    const day = (key: string) => first.cells.find((cell) => cell.key === key)!;
    expect(day("2026-11-30").days[0]).toMatchObject({ label: "30", inMonth: false });
    expect(day("2026-11-30").cards).toEqual([]);
    expect(day("2026-12-01").days[0]).toMatchObject({
      label: "Dec 1",
      inMonth: true,
      isToday: false,
    });
    expect(day("2026-12-02").days[0].isToday).toBe(true);
    expect(day("2026-12-02").cards.map((card) => [card.title, card.time, card.change])).toEqual([
      ["Day Shift", "7 AM - 3 PM", null],
      ["Evening Shift", "3 PM - 11 PM", "modified"],
    ]);
    expect(day("2026-12-03").cards).toEqual([]);
    expect(first.cells[0].days[0].isWeekend).toBe(true);
  });

  it("draws a run of one absence as one bar per week", () => {
    const weeks = buildHomeMonthWeeks({
      monthKey: "2026-12-01",
      todayKey: "2026-12-02",
      items: ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"].map(vacation),
      absenceNameById: names,
    });
    const run = weeks[1].cells.find((cell) => cell.kind === "run")!;
    expect(run.span).toBe(3);
    expect(run.days.map((d) => d.label)).toEqual(["10", "11", "12"]);
    expect(run.cards[0]).toMatchObject({ title: "Vacation ×3", time: "All day" });
    const next = weeks[2].cells.find((cell) => cell.kind === "run")!;
    expect(next.span).toBe(2);
    expect(weeks[1].cells.reduce((sum, cell) => sum + cell.span, 0)).toBe(7);
    const single = buildHomeMonthWeeks({
      monthKey: "2026-12-01",
      todayKey: "2026-12-02",
      items: [vacation("2026-12-16")],
      absenceNameById: names,
    })[2].cells.find((cell) => cell.key === "2026-12-16")!;
    expect(single.kind).toBe("day");
    expect(single.cards[0].title).toBe("Vacation");
  });
});

describe("buildHomeMonthLegend", () => {
  it("counts each shift with its hours and each absence's days", () => {
    expect(
      buildHomeMonthLegend({
        monthKey: "2026-12-01",
        items: [
          item("2026-12-01"),
          item("2026-12-02"),
          item("2026-12-03", { title: "Night Shift", startTime: "23:00", endTime: "07:00" }),
          item("2026-12-04", { isDeletedHistory: true }),
          item("2026-11-30"),
          vacation("2026-12-10"),
          vacation("2026-12-11"),
        ],
        absenceNameById: names,
      }).map((row) => [row.name, row.count]),
    ).toEqual([
      ["Day Shift", "2 · 16h"],
      ["Night Shift", "1 · 8h"],
      ["Vacation", "2 days"],
    ]);
  });

  it("names each shift's schedule area, and the same shift in two areas is two rows", () => {
    expect(
      buildHomeMonthLegend({
        monthKey: "2026-12-01",
        items: [
          item("2026-12-01", { focusAreaName: "Skilled Nursing" }),
          item("2026-12-02", { focusAreaName: "Skilled Nursing" }),
          item("2026-12-03", { focusAreaName: "Sheltered Care" }),
          vacation("2026-12-10"),
        ],
        absenceNameById: names,
      }).map((row) => [row.name, row.area, row.count]),
    ).toEqual([
      ["Day Shift", "Skilled Nursing", "2 · 16h"],
      ["Day Shift", "Sheltered Care", "1 · 8h"],
      ["Vacation", null, "1 day"],
    ]);
  });
});
