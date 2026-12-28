import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  buildNavGroups,
  VALID_SECTIONS,
  type NavPermissions,
} from "@/components/settings/nav-config";
import { CoachMarks } from "./CoachMarks";
import { CoachView } from "./CoachView";
import { bringIntoView, findTargets, isCutOff, measureTargets } from "./coach-steps";
import { guidesFor, pathOf, type LessonId } from "./guides";
import { marksTourSteps } from "./marks-tour";
import { homeTourSteps } from "./home-tour";
import { peopleTourSteps } from "./people-tour";
import { personTourSteps } from "./person-tour";
import { reportsTourSteps } from "./reports-tour";
import { profileTourSteps } from "./profile-tour";
import { settingsTourSteps } from "./settings-tour";
import { viewsTourSteps } from "./views-tour";
import { codedShift, scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";

const facts: ScheduleTourFacts = {
  view: "week",
  hasEntries: true,
  requestsWaiting: 2,
  canEditShifts: true,
  canPrint: true,
  hasNames: false,
  coded: null,
};
const step = (id: string, overrides: Partial<ScheduleTourFacts> = {}) =>
  scheduleTourSteps({ ...facts, ...overrides }).find((candidate) => candidate.id === id)!;

const NO_SETTINGS: NavPermissions = {
  canManageOrg: false,
  canAccessSettings: false,
  isSuperAdmin: false,
  isGridmaster: false,
  canManageOrgLabels: false,
  canViewOrgLabels: false,
  canManageFocusAreas: false,
  canViewFocusAreas: false,
  canManageScheduleDefinitions: false,
  canViewScheduleDefinitions: false,
  canManageIndicatorTypes: false,
  canViewIndicatorTypes: false,
  canManageOrgSettings: false,
  canManageCoverageRequirements: false,
  canViewCoverageRequirements: false,
};

const TOURS = ["schedule-tour", "marks-tour", "views-tour"];

describe("guidesFor", () => {
  const scheduler = {
    canViewSchedule: true,
    canEditShifts: true,
    canApproveShiftRequests: true,
    canPublishSchedule: true,
    canViewStaff: false,
    canViewEmployeeDetails: false,
    canManageEmployees: false,
    isOnSchedule: true,
    canOpenDashboard: true,
    canOpenReports: false,
    canOpenSettings: false,
    canOpenSandbox: true,
    isInSandbox: false,
    isPhone: false,
    hiddenLessons: [] as LessonId[],
  };
  const allIdsFor = (person: Partial<typeof scheduler>) =>
    guidesFor({ ...scheduler, ...person }).flatMap(({ groups }) =>
      groups.flatMap(({ guides }) => guides.map(({ id }) => id)),
    );
  const idsFor = (person: Partial<typeof scheduler>) =>
    allIdsFor(person).filter((id) => id !== "home-tour" && id !== "profile-tour");
  const manager = {
    canViewSchedule: false,
    canViewStaff: true,
    canViewEmployeeDetails: true,
    canManageEmployees: true,
  };

  it("starts everyone on the Dashboard and ends with their profile", () => {
    const nobody = { ...manager, canViewStaff: false };
    expect(allIdsFor(nobody)).toEqual(["home-tour", "profile-tour"]);
    expect(allIdsFor({})[0]).toBe("home-tour");
  });

  it("offers a page's tour only to people who can open it", () => {
    const nobody = { ...manager, canViewStaff: false, canOpenDashboard: false };
    expect(allIdsFor(nobody)).toEqual(["profile-tour"]);
    expect(allIdsFor({ ...nobody, canOpenReports: true, canOpenSettings: true })).toEqual([
      "reports-tour",
      "settings-tour",
      "profile-tour",
    ]);
  });

  it("offers People guides by what someone can do there", () => {
    expect(idsFor(manager)).toEqual([
      "people-tour",
      "person-tour",
      "invite-tour",
      "add-person",
      "change-status",
    ]);
    expect(idsFor({ ...manager, canManageEmployees: false })).toEqual(["person-tour"]);
    expect(
      idsFor({ ...manager, canManageEmployees: false, canViewEmployeeDetails: false }),
    ).toEqual([]);
  });

  it("doesn't teach inviting in the sandbox, which sends no invitations", () => {
    expect(idsFor({ ...manager, isInSandbox: true })).not.toContain("invite-tour");
  });

  it("leaves out lessons there is nothing to practice on", () => {
    const lessons = idsFor({ ...manager, canViewSchedule: true });
    const hiddenLessons: LessonId[] = ["auto-build", "change-status"];
    expect(idsFor({ ...manager, canViewSchedule: true, hiddenLessons })).toEqual(
      lessons.filter((id) => id !== "auto-build" && id !== "change-status"),
    );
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
      "fill-day",
      "copy-shift",
      "fill-week",
      "publish-changes",
      "correct-day",
      "answer-requests",
    ]);
  });

  it("offers only what can be done here", () => {
    expect(idsFor({ canOpenSandbox: false })).toEqual(TOURS);
    expect(allIdsFor({ isPhone: true })).toEqual([]);
    expect(idsFor({ canPublishSchedule: false })).not.toContain("correct-day");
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
      "call-off",
      "answer-teammate",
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

describe("personTourSteps", () => {
  it("explains an invitation only for someone who can't sign in yet", () => {
    const tour = (hasAccount: boolean) =>
      personTourSteps({
        canManage: true,
        canChangeAccess: true,
        isScheduled: true,
        hasRequests: true,
        hasActivity: true,
        hasAccount,
      });
    expect(tour(true).map(({ id }) => id)).not.toContain("invitation");
    expect(tour(false).map(({ id }) => id)).toContain("invitation");
    const access = (hasAccount: boolean) => tour(hasAccount).find(({ id }) => id === "access")!;
    expect(access(false).body).toContain("once they accept an invitation");
    expect(access(true).body).not.toContain("invitation");
  });
});

describe("profileTourSteps", () => {
  const idsOf = (facts: Partial<Parameters<typeof profileTourSteps>[0]>) =>
    profileTourSteps({
      hasRecord: true,
      isOnSchedule: true,
      canChangeOwnName: false,
      ...facts,
    }).map(({ id }) => id);

  it("goes through the page's tabs in order", () => {
    const views = profileTourSteps({ hasRecord: true, isOnSchedule: true, canChangeOwnName: false })
      .flatMap(({ view }) => view ?? [])
      .filter((view, index, all) => view !== all[index - 1]);
    expect(views).toEqual([
      "profile-account",
      "profile-schedule",
      "profile-alerts",
      "profile-security",
      "profile-privacy",
    ]);
  });

  it("leaves out what someone doesn't have", () => {
    expect(idsOf({})).toEqual(expect.arrayContaining(["name", "record", "calendar"]));
    expect(idsOf({ canChangeOwnName: true })).toEqual(idsOf({}));
    expect(idsOf({ isOnSchedule: false })).not.toContain("calendar");
    expect(idsOf({ hasRecord: false })).not.toContain("record");
  });
});

describe("settingsTourSteps", () => {
  const labels = {
    areasLabel: "wings",
    rolesLabel: "positions",
    certificationsLabel: "licenses",
  };

  it("introduces the page, then covers every section in the sidebar's order", () => {
    const sections = buildNavGroups({
      ...NO_SETTINGS,
      canAccessSettings: true,
      isSuperAdmin: true,
      canManageOrgLabels: true,
      canManageFocusAreas: true,
      canManageOrgSettings: true,
      canManageScheduleDefinitions: true,
      canManageCoverageRequirements: true,
      canManageIndicatorTypes: true,
    }).flatMap(({ items }) => items.map(({ id }) => id));
    expect([...sections].sort()).toEqual([...VALID_SECTIONS].sort());
    expect(settingsTourSteps({ sections, ...labels }).map(({ id }) => id)).toEqual([
      "intro",
      "sidebar",
      ...sections,
    ]);
  });

  it("uses this organization's words", () => {
    const [, , jobs] = settingsTourSteps({ sections: ["schedule-jobs"], ...labels });
    expect(jobs!.view).toBe("settings-schedule-jobs");
    expect(jobs!.body).toContain("positions and licenses");
  });
});

describe("viewsTourSteps", () => {
  it("skips 2 Weeks where the window can't show it", () => {
    const facts = {
      canEditShifts: true,
      hasTwoWeeks: true,
      hasPayPeriod: true,
      coded: null,
    };
    const viewsOf = (hasTwoWeeks: boolean) =>
      viewsTourSteps({ ...facts, hasTwoWeeks }).flatMap(({ view }) => view ?? []);
    expect(viewsOf(true)).toEqual(["day", "week", "twoWeeks", "month"]);
    expect(viewsOf(false)).toEqual(["day", "week", "month"]);
  });
});

describe("measureTargets", () => {
  const measure = (rect: DOMRect) => {
    const element = document.createElement("div");
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
    return measureTargets([element]);
  };

  it("points at the top of something too big to leave the card room", () => {
    expect(measure(new DOMRect(100, 20, 824, 900))).toMatchObject({ top: 20, height: 498 });
    expect(measure(new DOMRect(500, 20, 524, 900))).toMatchObject({ top: 20, height: 740 });
    expect(measure(new DOMRect(100, 300, 824, 900))).toMatchObject({ top: 300, height: 460 });
  });
});

describe("the app's header", () => {
  it("covers what scrolls under it, and nothing in a dialog", () => {
    const header = document.createElement("div");
    header.dataset.appTop = "";
    vi.spyOn(header, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 390, 56));
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const [onPage, inDialog] = [document.createElement("div"), document.createElement("div")];
    for (const element of [onPage, inDialog])
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 30, 300, 40));
    dialog.append(inDialog);
    document.body.append(header, dialog, onPage);
    expect(isCutOff([onPage])).toBe(true);
    expect(isCutOff([inDialog])).toBe(false);

    const controls = document.createElement("div");
    controls.dataset.pageTop = "";
    controls.style.top = "56px";
    vi.spyOn(controls, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 56, 390, 400));
    document.body.append(controls);
    const day = document.createElement("button");
    const place = vi.spyOn(day, "getBoundingClientRect");
    document.body.append(day);
    place.mockReturnValue(new DOMRect(200, 420, 60, 60));
    expect(isCutOff([day])).toBe(true);
    place.mockReturnValue(new DOMRect(200, 460, 60, 60));
    expect(isCutOff([day])).toBe(false);
    header.remove();
    dialog.remove();
    onPage.remove();
  });
});

describe("isCutOff", () => {
  it("sees a day past the foot of the page, or past the edge of a table that scrolls sideways", () => {
    document.body.innerHTML = `<div id="table" style="overflow-x: auto"><button>D</button></div>`;
    const [table, day] = [document.getElementById("table")!, document.querySelector("button")!];
    const box = (element: HTMLElement, rect: DOMRect) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
    vi.spyOn(table, "scrollWidth", "get").mockReturnValue(900);
    vi.spyOn(table, "clientWidth", "get").mockReturnValue(360);
    box(table, new DOMRect(0, 0, 360, 600));

    box(day, new DOMRect(200, 300, 70, 50));
    expect(isCutOff([day])).toBe(false);
    box(day, new DOMRect(200, window.innerHeight - 20, 70, 50));
    expect(isCutOff([day])).toBe(true);
    box(day, new DOMRect(330, 300, 70, 50));
    expect(isCutOff([day])).toBe(true);
    document.body.innerHTML = "";
  });
});

describe("page tours", () => {
  const people = { areaNoun: "wing", certificationsLabel: "licenses", canViewRecurring: true };

  it("goes through every section of People", () => {
    const viewsOf = (facts: Partial<typeof people>) =>
      peopleTourSteps({ ...people, ...facts }).flatMap(({ view }) => view ?? []);
    expect(new Set(viewsOf({}))).toEqual(
      new Set(["people", "people-requests", "people-recurring"]),
    );
    expect(viewsOf({ canViewRecurring: false })).not.toContain("people-recurring");
  });

  it("each open with what the page is for", () => {
    const tours = [
      homeTourSteps({ canApprove: false, approvalRequired: true }),
      scheduleTourSteps(facts),
      scheduleTourSteps({ ...facts, canEditShifts: false }),
      peopleTourSteps(people),
      reportsTourSteps({ areasLabel: "wings" }),
    ];
    for (const [first] of tours) {
      expect(first).toMatchObject({ id: "intro", isAlwaysShown: true });
    }
  });
});

describe("homeTourSteps", () => {
  it("says what accepting does by the organization's own rule", () => {
    const bodies = (approvalRequired: boolean) =>
      homeTourSteps({ canApprove: false, approvalRequired })
        .map((step) => step.body)
        .join(" ");
    expect(bodies(true)).toContain("If you accept, it still needs approval");
    expect(bodies(false)).toContain("the change goes on the schedule right away");
    expect(bodies(false)).not.toContain("it still needs approval");
  });

  it("never calls an absence or an empty day a shift", () => {
    const steps = homeTourSteps({ canApprove: true, approvalRequired: true });
    const targets = steps.map((step) => step.target);
    expect(targets).toContain("home-shift");
    expect(targets).toContain("home-no-shift");
    expect(steps.find((step) => step.id === "no-shift")?.title).toBe("Your day");
  });
});

describe("scheduleTourSteps", () => {
  it("explains a code where the Schedule shows codes, and names no code where it doesn't", () => {
    const coded = codedShift([
      { name: "Office", abbr: "Office" },
      { name: "Day Shift", abbr: "D" },
    ]);
    expect(step("layout", { coded }).body).toContain("D is Day Shift.");
    expect(step("own-row", { coded, canEditShifts: false }).body).toContain("D is Day Shift.");
    expect(step("layout").body).not.toContain(" is Day");
    expect(step("own-row", { canEditShifts: false }).body).not.toContain(" is Day");
    expect(step("layout", { coded, hasNames: true }).body).not.toContain(" is Day");
    expect(step("layout", { view: "month", coded, hasNames: true }).body).toContain(
      "D 3 means 3 people are on Day Shift.",
    );
    expect(
      codedShift([
        { name: "Office", abbr: "office" },
        { name: "Night", abbr: null },
      ]),
    ).toBeNull();
  });

  it("doesn't describe blocks that aren't there", () => {
    expect(step("layout", { hasEntries: false }).body).toMatch(/^Nothing is scheduled/);
  });

  it("points at what each view draws", () => {
    expect(step("layout").target).toBe("schedule-row");
    expect(step("layout", { view: "day" }).target).toBe("schedule-day");
    expect(step("layout", { view: "month" }).target).toBe("schedule-month");
  });

  it("draws a picture only of what the page can show", () => {
    expect(step("requests").picture).toBe("requests");
    expect(step("requests", { requestsWaiting: 0 }).picture).toBeUndefined();
  });

  it("names only the tools someone has", () => {
    expect(step("tools").body).toContain("print or export");
    expect(step("tools", { canPrint: false }).body).not.toContain("print");
    expect(step("tools", { view: "month" })).toBeUndefined();
  });

  it("says when no request is waiting", () => {
    expect(step("requests").body).toContain("how many are waiting");
    expect(step("requests", { requestsWaiting: 0 }).body).toContain("No requests are waiting");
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
          steps={scheduleTourSteps(facts).filter(({ id }) => id !== "intro")}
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
    const { onDone, onEnd } = renderTour(["schedule-open-shifts", "schedule-requests"]);

    expect(await screen.findByText("1 of 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Open shifts")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End tour" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledOnce();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("ends early on End tour and when the browser goes back", async () => {
    const { onDone, onEnd } = renderTour(["schedule-open-shifts", "schedule-requests"]);
    // The card is drawn again once it points at something, with a new button.
    await waitFor(() => expect(document.querySelector(".dg-coach-ring")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "End tour" }));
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

describe("something further down a panel", () => {
  it("is brought into view, and shows only where the panel does", () => {
    document.body.innerHTML = `<div role="dialog" style="position: fixed">
      <div id="scroller" style="overflow-y: auto"><section>Notes</section></div>
      <footer>Save</footer></div>`;
    const scroller = document.getElementById("scroller")!;
    const [notes, foot] = [
      document.querySelector("section")!,
      document.querySelector<HTMLElement>("footer")!,
    ];
    const box = (element: HTMLElement, rect: DOMRect) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
    vi.spyOn(scroller, "scrollHeight", "get").mockReturnValue(900);
    vi.spyOn(scroller, "clientHeight", "get").mockReturnValue(400);
    const scrollBy = vi.fn();
    Object.assign(scroller, { scrollBy });
    box(scroller, new DOMRect(500, 100, 400, 400));
    box(foot, new DOMRect(500, 500, 400, 60));

    box(notes, new DOMRect(500, 560, 400, 100));
    expect(isCutOff([notes])).toBe(true);
    expect(measureTargets([notes])).toBeNull();
    bringIntoView([notes]);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 448 }));

    box(notes, new DOMRect(500, 450, 400, 100));
    expect(measureTargets([notes])).toMatchObject({ top: 450, height: 50 });

    scrollBy.mockClear();
    box(notes, new DOMRect(500, 112, 400, 100));
    bringIntoView([notes]);
    bringIntoView([foot]);
    expect(scrollBy).not.toHaveBeenCalled();
    document.body.innerHTML = "";
  });
});
