import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoachMarks } from "./CoachMarks";
import { findTargets } from "./coach-steps";
import { guidesFor } from "./guides";
import { scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";

const facts: ScheduleTourFacts = { view: "week", hasEntries: true, requestsWaiting: 2 };
const step = (id: string, overrides: Partial<ScheduleTourFacts> = {}) =>
  scheduleTourSteps({ ...facts, ...overrides }).find((candidate) => candidate.id === id)!;

describe("guidesFor", () => {
  it("offers the tour to people who edit the schedule", () => {
    const groups = guidesFor({ canViewSchedule: true, canEditShifts: true });
    expect(groups.flatMap((group) => group.guides.map((guide) => guide.id))).toEqual([
      "schedule-tour",
    ]);
  });

  it("offers nothing to someone it wasn't written for", () => {
    expect(guidesFor({ canViewSchedule: true, canEditShifts: false })).toEqual([]);
  });
});

describe("scheduleTourSteps", () => {
  it("names the period on screen", () => {
    expect(step("period").title).toBe("This is the week you’re looking at");
    expect(step("period", { view: "twoWeeks" }).title).toBe(
      "These are the two weeks you’re looking at",
    );
    expect(step("period", { view: "month" }).body).toBe(
      "The arrows move to earlier or later months.",
    );
    expect(step("period", { view: "day" }).body).toBe("The arrows move to earlier or later days.");
  });

  it("doesn't describe blocks that aren't there", () => {
    expect(step("layout", { hasEntries: false }).body).toContain("Nothing is scheduled here yet.");
  });

  it("points at what each view draws", () => {
    expect(step("layout").target).toBe("schedule-row");
    expect(step("layout", { view: "day" }).target).toBe("schedule-day");
    expect(step("layout", { view: "month" }).target).toBe("schedule-month");
  });

  it("draws a picture only of what the page can show", () => {
    expect(step("period").picture).toBe("period");
    expect(step("period", { view: "month" }).picture).toBeUndefined();
    expect(step("layout", { view: "day" }).picture).toBeUndefined();
    expect(step("layout", { hasEntries: false }).picture).toBeUndefined();
    expect(step("requests", { requestsWaiting: 0 }).picture).toBeUndefined();
  });

  it("says when no request is waiting", () => {
    expect(step("requests").body).toContain("The number is how many are waiting.");
    expect(step("requests", { requestsWaiting: 0 }).body).toContain("None are waiting right now.");
  });
});

describe("CoachMarks", () => {
  beforeEach(() => {
    window.scrollBy = vi.fn();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 200, 40),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  function renderTour(targets: string[]) {
    const onDone = vi.fn();
    const onEnd = vi.fn();
    render(
      <>
        {targets.map((target) => (
          <div key={target} data-tour={target} />
        ))}
        <CoachMarks
          steps={scheduleTourSteps(facts)}
          endLabel="End tour"
          onDone={onDone}
          onEnd={onEnd}
        />
      </>,
    );
    return { onDone, onEnd };
  }

  it("leaves out what isn't on the page, and counts only the rest", async () => {
    const { onDone, onEnd } = renderTour(["schedule-period", "schedule-requests"]);

    expect(await screen.findByText("1 of 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Requests from staff wait here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End tour" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledOnce();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("ends early on End tour and when the browser goes back", async () => {
    const { onDone, onEnd } = renderTour(["schedule-period", "schedule-requests"]);
    fireEvent.click(await screen.findByRole("button", { name: "End tour" }));
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(onEnd).toHaveBeenCalledTimes(2);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("points at neighboring rows that have something to show", () => {
    const row = (id: number, filled: boolean) => (
      <div
        key={id}
        data-testid={`row-${id}`}
        data-tour="schedule-row"
        data-tour-filled={filled || undefined}
      />
    );
    render(
      <>
        <div role="grid">{[0, 1].map((id) => row(id, false))}</div>
        <div role="grid">{[2, 3, 4, 5, 6, 7, 8].map((id) => row(id, id >= 6))}</div>
      </>,
    );
    expect(findTargets(step("layout")).map((element) => element.dataset.testid)).toEqual([
      "row-6",
      "row-7",
      "row-8",
    ]);
  });

  it("ends when there is nothing to point at", async () => {
    const { onEnd } = renderTour([]);
    await waitFor(() => expect(onEnd).toHaveBeenCalled());
  });
});
