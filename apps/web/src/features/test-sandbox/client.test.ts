import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reopenPage } from "./client";

const reload = vi.fn();
const assign = vi.fn();
const openAt = (pathname: string) => vi.stubGlobal("location", { pathname, reload, assign });

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

it("opens the same page again", () => {
  openAt("/people");
  reopenPage();
  expect(reload).toHaveBeenCalledOnce();
  expect(assign).not.toHaveBeenCalled();
});

it("opens People from a person's page, since the other organization has no such person", () => {
  openAt("/people/f7c2e30f-3340-4c80-b924-bff10e9c5e5c");
  reopenPage();
  expect(assign).toHaveBeenCalledWith("/people");
  expect(reload).not.toHaveBeenCalled();
});

it("opens a lesson on the week that has what it needs", () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 9), toFake: ["Date"] });
  openAt("/people");
  reopenPage("correct-day");
  reopenPage("publish-changes");
  reopenPage("fill-week");
  reopenPage("change-day");
  vi.useRealTimers();
  expect(assign.mock.calls).toEqual([
    ["/schedule?date=2026-12-26"],
    ["/schedule?date=2027-01-03"],
    ["/schedule?date=2027-01-10"],
    ["/schedule"],
  ]);
});
