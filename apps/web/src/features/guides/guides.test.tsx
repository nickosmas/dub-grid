import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { CoachMarks } from "./CoachMarks";
import { CoachView } from "./CoachView";
import { findTargets, isCutOff } from "./coach-steps";
import { guidesFor, pathOf } from "./guides";
import { marksTourSteps } from "./marks-tour";
import { viewsTourSteps } from "./views-tour";
import { codedShift, scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";

const facts: ScheduleTourFacts = {
  view: "week",
  hasEntries: true,
  requestsWaiting: 2,
  canEditShifts: true,
  coded: null,
};
const step = (id: string, overrides: Partial<ScheduleTourFacts> = {}) =>
  scheduleTourSteps({ ...facts, ...overrides }).find((candidate) => candidate.id === id)!;

const TOURS = ["schedule-tour", "marks-tour", "views-tour"];

describe("guidesFor", () => {
  const scheduler = {
    canViewSchedule: true,
    canEditShifts: true,
    canApproveShiftRequests: true,
    canViewStaff: false,
    canViewEmployeeDetails: false,
    canManageEmployees: false,
    isOnSchedule: true,
    canOpenSandbox: true,
    isInSandbox: false,
    isPhone: false,
  };
  const idsFor = (person: Partial<typeof scheduler>) =>
    guidesFor({ ...scheduler, ...person }).flatMap(({ groups }) =>
      groups.flatMap(({ guides }) => guides.map(({ id }) => id)),
    );
  const manager = {
    canViewSchedule: false,
    canViewStaff: true,
    canViewEmployeeDetails: true,
    canManageEmployees: true,
  };

  it("offers People guides by what someone can do there", () => {
    expect(idsFor(manager)).toEqual([
      "people-tour",
      "person-tour",
      "invite-tour",
      "add-person",
      "change-status",
    ]);
    expect(idsFor({ ...manager, canManageEmployees: false })).toEqual([
      "people-tour",
      "person-tour",
    ]);
    expect(
      idsFor({ ...manager, canManageEmployees: false, canViewEmployeeDetails: false }),
    ).toEqual(["people-tour"]);
  });

  it("doesn't teach inviting in the sandbox, which sends no invitations", () => {
    expect(idsFor({ ...manager, isInSandbox: true })).not.toContain("invite-tour");
  });

  it("puts each guide under the page it opens on", () => {
    for (const { path, groups } of guidesFor({ ...scheduler, ...manager, canViewSchedule: true })) {
      for (const { guides } of groups) {
        for (const { id } of guides) expect(pathOf(id)).toBe(path);
      }
    }
  });

  it("offers people who edit the schedule its tour and lessons", () => {
    expect(idsFor({})).toEqual([
      "schedule-tour",
      "marks-tour",
      "views-tour",
      "auto-build",
      "change-day",
      "answer-requests",
    ]);
  });

  it("offers only what can be done here", () => {
    expect(idsFor({ canOpenSandbox: false })).toEqual(TOURS);
    expect(idsFor({ isPhone: true })).not.toContain("auto-build");
    expect(idsFor({ canApproveShiftRequests: false })).not.toContain("answer-requests");
  });

  it("offers staff lessons about their own shifts", () => {
    expect(idsFor({ canEditShifts: false })).toEqual([
      "schedule-tour",
      "marks-tour",
      "views-tour",
      "offer-shift",
      "swap-shift",
      "pick-up-shift",
    ]);
    expect(idsFor({ canEditShifts: false, isOnSchedule: false })).toEqual(TOURS);
    expect(idsFor({ canViewSchedule: false })).toEqual([]);
  });
});

describe("marksTourSteps", () => {
  const marks = { view: "week", canEditShifts: true, hasNotes: true, hasAreas: true } as const;
  const idsOf = (overrides: Partial<Parameters<typeof marksTourSteps>[0]> = {}) =>
    marksTourSteps({ ...marks, ...overrides }).map(({ id }) => id);

  it("tells only schedule editors about marks only they see", () => {
    expect(idsOf()).toEqual(expect.arrayContaining(["drafts", "changes", "publishing"]));
    const staff = idsOf({ canEditShifts: false });
    for (const id of ["drafts", "changes", "publishing"]) expect(staff).not.toContain(id);
    expect(staff).toContain("requests");
  });

  it("leaves out what the view or the organization doesn't have", () => {
    expect(idsOf({ hasNotes: false })).not.toContain("notes");
    expect(idsOf({ view: "day" })).not.toContain("counts");
    expect(
      marksTourSteps({ ...marks, hasAreas: false }).find(({ id }) => id === "extras")!.body,
    ).not.toContain("area");
  });
});

describe("viewsTourSteps", () => {
  it("skips 2 Weeks where the window can't show it", () => {
    const facts = { canEditShifts: true, hasTwoWeeks: true, hasPayPeriod: true };
    const viewsOf = (hasTwoWeeks: boolean) =>
      viewsTourSteps({ ...facts, hasTwoWeeks }).flatMap(({ view }) => view ?? []);
    expect(viewsOf(true)).toEqual(["day", "week", "twoWeeks", "month"]);
    expect(viewsOf(false)).toEqual(["day", "week", "month"]);
  });
});

describe("isCutOff", () => {
  it("sees a day under the card, or past the edge of a table that scrolls sideways", () => {
    document.body.innerHTML = `<div id="table" style="overflow-x: auto"><button>D</button></div>`;
    const [table, day] = [document.getElementById("table")!, document.querySelector("button")!];
    const box = (element: HTMLElement, rect: DOMRect) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
    vi.spyOn(table, "scrollWidth", "get").mockReturnValue(900);
    vi.spyOn(table, "clientWidth", "get").mockReturnValue(360);
    box(table, new DOMRect(0, 0, 360, 600));

    box(day, new DOMRect(200, 300, 70, 50));
    expect(isCutOff([day], 640)).toBe(false);
    expect(isCutOff([day], 320)).toBe(true);
    box(day, new DOMRect(330, 300, 70, 50));
    expect(isCutOff([day], 640)).toBe(true);
    document.body.innerHTML = "";
  });
});

describe("scheduleTourSteps", () => {
  it("explains a code where the Schedule shows codes, and names no code where it doesn't", () => {
    const coded = codedShift([
      { name: "Office", abbr: "Office" },
      { name: "Day Shift", abbr: "D" },
    ]);
    expect(step("layout", { coded }).body).toContain("shown by code: D is Day Shift.");
    expect(step("own-row", { coded, canEditShifts: false }).body).toContain("D is Day Shift.");
    expect(step("layout").body).toMatch(/^Solid blocks are shifts\. /);
    expect(step("own-row", { canEditShifts: false }).body).not.toContain("code");
    expect(
      codedShift([
        { name: "Office", abbr: "office" },
        { name: "Night", abbr: null },
      ]),
    ).toBeNull();
  });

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

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}
  >
    {children}
  </QueryClientProvider>
);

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
      { wrapper },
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
      { wrapper },
    );
    expect(findTargets(step("layout")).map((element) => element.dataset.testid)).toEqual([
      "row-6",
      "row-7",
      "row-8",
    ]);
  });

  it("scrolls to what it points at once the page has drawn it", async () => {
    render(
      <CoachView
        step={step("requests", { requestsWaiting: 0 })}
        count="1 of 1"
        onEnd={vi.fn()}
        actions={null}
        actionRef={{ current: null }}
        isShownWithoutTarget={false}
      />,
      { wrapper },
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(window.scrollBy).not.toHaveBeenCalled();

    const late = document.createElement("div");
    late.dataset.tour = "schedule-requests";
    late.getBoundingClientRect = () => new DOMRect(100, 1700, 160, 50);
    document.body.append(late);
    await waitFor(() => expect(window.scrollBy).toHaveBeenCalled());
    late.remove();
  });

  it("ends when there is nothing to point at", async () => {
    const { onEnd } = renderTour([]);
    await waitFor(() => expect(onEnd).toHaveBeenCalled());
  });
});
