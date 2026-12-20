import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/hint";
import MonthDayCell from "./MonthDayCell";
import type { MonthDay, MonthShiftGroup } from "./monthModel";

const group = {
  key: "day",
  code: "D",
  name: "Day Shift",
  hours: null,
  color: "#bae6fd",
  text: "#0c4a6e",
  people: [{}, {}, {}],
  coverage: [],
  short: 1,
} as unknown as MonthShiftGroup;

const day = {
  date: new Date(2026, 11, 22),
  dateKey: "2026-12-22",
  isToday: false,
  isPast: false,
  areas: [{ focusAreaId: 1, name: "East Wing", groups: [group] }],
  openShifts: [{ id: "os-1" }],
  off: [],
  absent: 0,
  otherRequests: [],
  working: 3,
  short: 1,
  hasDraft: true,
  waitingOn: "manager",
  hasHighlighted: false,
} as unknown as MonthDay;

function renderCell(compact: boolean) {
  return render(
    <TooltipProvider>
      <MonthDayCell
        day={day}
        isSelected={false}
        isFocusTarget
        singleArea={false}
        hasSearch={false}
        compact={compact}
        isDark={false}
        onSelect={() => {}}
      />
    </TooltipProvider>,
  );
}

async function hoverFor(element: Element | null, text: string) {
  const user = userEvent.setup();
  await user.hover(element as HTMLElement);
  expect(
    await screen.findByText(text, { selector: '[data-slot="tooltip-content"]' }),
  ).toBeVisible();
  await user.unhover(element as HTMLElement);
}

describe("MonthDayCell hints", () => {
  it("words the chip, the request fold and the draft ring", async () => {
    const { container } = renderCell(false);
    await hoverFor(container.querySelector(".dg-month-chip"), "Day Shift: 3 scheduled, 1 short");
    await hoverFor(container.querySelector(".dg-month-fold"), "A request is waiting on a manager");
    await hoverFor(container.querySelector(".dg-month-draft-hint"), "Has unpublished changes");
  });

  it("words the compact dots", async () => {
    const { container } = renderCell(true);
    await hoverFor(
      container.querySelector('.dg-month-dot[data-kind="short"]'),
      "Short staffed: 1 more needed",
    );
    await hoverFor(container.querySelector('.dg-month-dot[data-kind="open"]'), "1 open shift");
  });
});
