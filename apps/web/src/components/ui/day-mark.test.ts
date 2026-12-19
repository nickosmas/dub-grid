import { describe, expect, it } from "vitest";
import { dayMarkClass } from "./day-mark";

const day = { isSelected: false, isToday: false, isDisabled: false, isCurrentMonth: true };

describe("dayMarkClass", () => {
  it("marks today with a red number and no fill", () => {
    const classes = dayMarkClass({ ...day, isToday: true });
    expect(classes).toContain("text-[var(--dg-color-today)]");
    expect(classes).not.toContain("bg-[var(--dg-color-today)]");
  });

  it("fills the chosen day with a dark circle, never brand blue", () => {
    const classes = dayMarkClass({ ...day, isSelected: true });
    expect(classes).toContain("bg-[var(--dg-color-text-primary)]");
    expect(classes).not.toContain("brand");
  });

  it("fills today in red once it is chosen", () => {
    expect(dayMarkClass({ ...day, isSelected: true, isToday: true })).toContain(
      "bg-[var(--dg-color-today)]",
    );
  });

  it("keeps today red in a month other than the one shown", () => {
    expect(dayMarkClass({ ...day, isToday: true, isCurrentMonth: false })).toContain(
      "text-[var(--dg-color-today)]",
    );
  });

  it("dims a day that can't be picked", () => {
    expect(dayMarkClass({ ...day, isDisabled: true })).toContain("opacity-35");
  });
});
