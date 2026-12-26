import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import {
  clearScheduleArrivals,
  loadScheduleArrival,
  openingScheduleView,
  SCHEDULE_ARRIVAL_LIMIT_MS,
} from "./schedule-arrival";
import { readScheduleWindow, writeScheduleWindow } from "./schedule-cache";

const { fetchShifts, fetchScheduleNotes, fetchEmployees } = vi.hoisted(() => ({
  fetchShifts: vi.fn(),
  fetchScheduleNotes: vi.fn(),
  fetchEmployees: vi.fn(),
}));
vi.mock("@/features/schedule/client", () => ({ fetchShifts, fetchScheduleNotes }));
vi.mock("@/hooks/useEmployees", () => ({
  employeesQueryOptions: (orgId: string) => ({
    queryKey: ["roster", orgId],
    queryFn: fetchEmployees,
  }),
}));

const ORG = "org-1";
const visit = { orgId: ORG, canEditShifts: true, initialDate: null, isDay: false };

function clientWithOrg(org: Record<string, unknown> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.org.bootstrap(), {
    org: { id: ORG, timezone: "America/New_York", payPeriodStartDate: "2026-12-20", ...org },
  });
  return client;
}

function screenIsNarrow(narrow: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: narrow }) as never;
}

const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-29T15:00:00Z") });
  screenIsNarrow(false);
  fetchShifts.mockReset().mockResolvedValue({});
  fetchScheduleNotes.mockReset().mockResolvedValue([]);
  fetchEmployees.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = originalMatchMedia;
});

describe("where Schedule opens", () => {
  const today = new Date(2026, 11, 29);
  const base = { initialDate: null, isDay: false, payPeriodStartDate: "2026-12-20", today };

  it("opens two weeks from the pay period's start, with a week around them", () => {
    const view = openingScheduleView(base);
    expect(view.weekStart).toEqual(new Date(2026, 11, 20));
    expect(view.window).toEqual({ start: "2026-12-13", end: "2027-01-09" });
  });

  it("opens this week alone on a narrow screen", () => {
    screenIsNarrow(true);
    expect(openingScheduleView(base).weekStart).toEqual(new Date(2026, 11, 27));
    expect(openingScheduleView(base).window).toEqual({ start: "2026-12-20", end: "2027-01-09" });
  });

  it("opens the week holding a linked day in Day view", () => {
    const view = openingScheduleView({ ...base, initialDate: "2027-02-10", isDay: true });
    expect(view.window).toEqual({ start: "2027-01-31", end: "2027-02-20" });
  });
});

describe("loading the grid before Schedule opens", () => {
  it("leaves the first dates and the roster ready for the page", async () => {
    const client = clientWithOrg();
    await loadScheduleArrival(client, visit);

    expect(readScheduleWindow(client, ORG, true)?.window).toEqual({
      start: "2026-12-13",
      end: "2027-01-09",
    });
    expect(client.getQueryData(["roster", ORG])).toEqual([]);
    expect(loadScheduleArrival(client, visit)).toBeNull();
  });

  it("shares one load between reaching for the tab and opening it", () => {
    const client = clientWithOrg();
    expect(loadScheduleArrival(client, visit)).toBe(loadScheduleArrival(client, visit));
    expect(fetchShifts).toHaveBeenCalledTimes(1);
  });

  it("doesn't wait before the organization is known, or for another one", () => {
    expect(loadScheduleArrival(new QueryClient(), visit)).toBeNull();
    expect(loadScheduleArrival(clientWithOrg(), { ...visit, orgId: "org-2" })).toBeNull();
    expect(fetchShifts).not.toHaveBeenCalled();
  });

  it("lets the page open when the load fails, and asks again next time", async () => {
    const client = clientWithOrg();
    fetchShifts.mockRejectedValueOnce(new Error("offline"));
    await expect(loadScheduleArrival(client, visit)).resolves.toBeUndefined();
    expect(readScheduleWindow(client, ORG, true)).toBeNull();

    clearScheduleArrivals(client);
    await loadScheduleArrival(client, visit);
    expect(readScheduleWindow(client, ORG, true)).not.toBeNull();
  });

  it("lets the page open when an answer never comes", async () => {
    fetchShifts.mockReturnValue(new Promise(() => {}));
    const arrival = loadScheduleArrival(clientWithOrg(), visit);
    await vi.advanceTimersByTimeAsync(SCHEDULE_ARRIVAL_LIMIT_MS);
    await expect(arrival).resolves.toBeUndefined();
  });

  it("keeps the larger window the page loaded meanwhile", async () => {
    const client = clientWithOrg();
    const arrival = loadScheduleArrival(client, visit);
    const window = { start: "2026-09-30", end: "2027-03-29" };
    writeScheduleWindow(client, ORG, { window, shifts: {}, notes: {}, canEditShifts: true });
    await arrival;
    expect(readScheduleWindow(client, ORG, true)?.window).toEqual(window);
  });
});
