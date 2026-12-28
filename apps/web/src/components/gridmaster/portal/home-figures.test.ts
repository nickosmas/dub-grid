import { describe, expect, it } from "vitest";
import type { BillingHistoryReport } from "@/features/gridmaster/billing-history";
import { lastDays, monthFigures } from "./home-figures";

const month = (name: string, paidCents: number, billedSeats: number, failedInvoices = 0) => ({
  month: name,
  revenue: [
    { currency: "usd", paidCents },
    { currency: "cad", paidCents: 100 },
  ],
  billedSeats,
  failedInvoices,
});
const report = (...months: ReturnType<typeof month>[]) =>
  ({ months }) as unknown as BillingHistoryReport;

describe("monthFigures", () => {
  it("sets the latest month beside the one before, in the main currency only", () => {
    expect(
      monthFigures(report(month("2026-11", 50_000, 40), month("2026-12", 45_000, 42, 1))),
    ).toEqual({
      month: "December",
      revenue: "$450.00",
      revenueBefore: "$500.00 in November",
      seats: "42",
      seatsBefore: "40 in November",
      failed: "1",
    });
  });

  it("has nothing beside it in the first month", () => {
    expect(monthFigures(report(month("2026-12", 0, 3)))?.revenueBefore).toBeUndefined();
  });

  it("has no figures before anything is recorded", () => {
    expect(monthFigures(undefined)).toBeUndefined();
    expect(monthFigures(report())).toBeUndefined();
  });
});

describe("lastDays", () => {
  it("ends today and crosses into the month before", () => {
    const days = lastDays(3, new Date(2027, 0, 2, 15));
    expect(days.map((day) => day.toDateString())).toEqual([
      "Thu Dec 31 2026",
      "Fri Jan 01 2027",
      "Sat Jan 02 2027",
    ]);
  });
});
