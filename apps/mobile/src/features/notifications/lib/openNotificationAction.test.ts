import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, replace, openURL } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  openURL: vi.fn(),
}));

vi.mock("expo-router", () => ({
  router: { push, replace },
}));

vi.mock("react-native", () => ({
  Linking: { openURL },
}));

import {
  isNotificationActionSupportedOnMobile,
  openNotificationAction,
  resolveAlertNativeRoute,
  resolveNativeRoute,
} from "./openNotificationAction";

const PERSON = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const REQUEST = "7a0c1d52-6a0b-4d1e-8f5e-2f6f0c9b1a77";

describe("resolveNativeRoute", () => {
  it("sends request hrefs to the Requests tab on their section, whichever path the web uses", () => {
    expect(resolveNativeRoute("/schedule?requests=approval")).toEqual({
      pathname: "/(tabs)/requests",
      params: { tab: "approval" },
    });
    expect(resolveNativeRoute("/schedule?requests=mine")).toEqual({
      pathname: "/(tabs)/requests",
      params: { tab: "mine" },
    });
    expect(resolveNativeRoute("/requests?id=req-1&tab=approval")).toEqual({
      pathname: "/(tabs)/requests",
      params: { tab: "approval", requestId: "req-1" },
    });
    expect(resolveNativeRoute("/schedule?requests=bogus")).toEqual({
      pathname: "/(tabs)/requests",
    });
  });

  it("opens the request itself when the href names one", () => {
    const page = { pathname: "/(tabs)/requests/[id]", params: { id: REQUEST } };
    expect(resolveNativeRoute(`/schedule?requests=mine&requestId=${REQUEST}`)).toEqual(page);
    expect(resolveNativeRoute(`/schedule?requests=approval&requestId=${REQUEST}`)).toEqual(page);
    expect(resolveNativeRoute(`/requests?id=${REQUEST}&tab=approval`)).toEqual(page);
  });

  it("sends the schedule to the Schedule tab carrying its date", () => {
    expect(resolveNativeRoute("/schedule?date=2026-10-05")).toEqual({
      pathname: "/(tabs)/team",
      params: { date: "2026-10-05" },
    });
    expect(resolveNativeRoute("/schedule")).toEqual({ pathname: "/(tabs)/team" });
    expect(resolveNativeRoute("/schedule?date=Oct%205")).toEqual({ pathname: "/(tabs)/team" });
  });

  it("sends a person to their screen and people to the tab", () => {
    expect(resolveNativeRoute(`/people/${PERSON}`)).toEqual({
      pathname: "/(tabs)/people/[id]",
      params: { id: PERSON },
    });
    expect(resolveNativeRoute("/people")).toEqual({ pathname: "/(tabs)/people" });
    expect(resolveNativeRoute("/people?section=requests")).toEqual({
      pathname: "/(tabs)/people/requests",
    });
    expect(resolveNativeRoute(`/people?section=requests&requestId=${PERSON}`)).toEqual({
      pathname: "/(tabs)/people/requests",
      params: { requestId: PERSON },
    });
    expect(resolveNativeRoute("/people/42")).toEqual({ pathname: "/(tabs)/people" });
  });

  it("sends security alerts to Profile > Security and the rest to Profile", () => {
    expect(resolveNativeRoute("/profile?section=security")).toEqual({
      pathname: "/(tabs)/profile/security",
    });
    expect(resolveNativeRoute("/profile/security")).toEqual({
      pathname: "/(tabs)/profile/security",
    });
    expect(resolveNativeRoute("/profile")).toEqual({ pathname: "/(tabs)/profile" });
  });

  it("keeps the inbox reachable and leaves settings to the web", () => {
    expect(resolveNativeRoute("/alerts")).toEqual({ pathname: "/alerts" });
    expect(resolveNativeRoute("/settings?section=org-billing")).toBeNull();
    expect(resolveNativeRoute("https://dubgrid.com/anything")).toBeNull();
  });
});

describe("openNotificationAction", () => {
  beforeEach(() => {
    push.mockClear();
    replace.mockClear();
    openURL.mockClear();
  });

  it("opens absolute URLs externally", () => {
    openNotificationAction("https://dubgrid.com/settings?section=org-billing");

    expect(openURL).toHaveBeenCalledWith("https://dubgrid.com/settings?section=org-billing");
    expect(push).not.toHaveBeenCalled();
  });

  it("pushes a bare route as a string and a parameterized one as an object", () => {
    openNotificationAction("/people");
    expect(push).toHaveBeenCalledWith("/(tabs)/people");

    // Over the People list, so Back has somewhere to go.
    openNotificationAction("/people?section=requests");
    expect(push).toHaveBeenCalledWith("/(tabs)/people/requests", { withAnchor: true });

    openNotificationAction("/schedule?date=2026-07-07");
    expect(push).toHaveBeenCalledWith({
      pathname: "/(tabs)/team",
      params: { date: "2026-07-07" },
    });
  });

  it("can replace instead of push, for a forwarding screen", () => {
    openNotificationAction("/profile?section=security", "replace");

    expect(replace).toHaveBeenCalledWith("/(tabs)/profile/security");
    expect(push).not.toHaveBeenCalled();
  });

  it("puts the list under a request it opens, so Back leads somewhere", () => {
    const page = { pathname: "/(tabs)/requests/[id]", params: { id: REQUEST } };
    openNotificationAction(`/schedule?requests=mine&requestId=${REQUEST}`);
    expect(push).toHaveBeenCalledWith(page, { withAnchor: true });

    openNotificationAction(`/schedule?requests=mine&requestId=${REQUEST}`, "replace");
    expect(replace).toHaveBeenCalledWith(page, { withAnchor: true });
  });

  it("does nothing for a web-only href", () => {
    openNotificationAction("/settings?section=org-billing");

    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(openURL).not.toHaveBeenCalled();
  });
});

describe("isNotificationActionSupportedOnMobile", () => {
  it("supports absolute URLs and every mapped path", () => {
    expect(isNotificationActionSupportedOnMobile("https://dubgrid.com/anything")).toBe(true);
    for (const href of [
      "/schedule",
      "/schedule?requests=mine",
      "/requests",
      `/people/${PERSON}`,
      "/profile?section=security",
      "/alerts",
    ]) {
      expect(isNotificationActionSupportedOnMobile(href), href).toBe(true);
    }
  });

  it("marks settings and unknown paths as web-only", () => {
    expect(isNotificationActionSupportedOnMobile("/settings?section=org-billing")).toBe(false);
    expect(isNotificationActionSupportedOnMobile("/reports")).toBe(false);
  });
});

describe("resolveAlertNativeRoute", () => {
  const ownShift = (date: string) => ({
    pathname: "/shift/[employeeId]/[date]",
    params: { employeeId: "emp-1", date, rangeStart: date, rangeEnd: date, source: "mine" },
  });

  it("opens the reader's own shift for a schedule note", () => {
    expect(
      resolveAlertNativeRoute(
        { type: "schedule_note_published", metadata: { date: "2026-10-05", mode: "delete" } },
        "emp-1",
      ),
    ).toEqual(ownShift("2026-10-05"));
  });

  it("opens the day on the schedule without a linked employee or a date", () => {
    expect(
      resolveAlertNativeRoute(
        { type: "schedule_note_published", metadata: { date: "2026-10-05" } },
        null,
      ),
    ).toEqual({ pathname: "/(tabs)/team", params: { date: "2026-10-05" } });
    expect(
      resolveAlertNativeRoute({ type: "schedule_note_published", metadata: {} }, "emp-1"),
    ).toEqual({ pathname: "/(tabs)/team" });
  });

  it("opens the request an alert is about", () => {
    expect(
      resolveAlertNativeRoute(
        { type: "shift_request_approved", metadata: { requestId: REQUEST } },
        "emp-1",
      ),
    ).toEqual({ pathname: "/(tabs)/requests/[id]", params: { id: REQUEST } });
  });

  it("leaves every other alert on its shared destination", () => {
    expect(
      resolveAlertNativeRoute({ type: "shift_change", metadata: { date: "2026-10-05" } }, "emp-1"),
    ).toEqual({ pathname: "/(tabs)/team", params: { date: "2026-10-05" } });
    expect(
      resolveAlertNativeRoute({ type: "billing_payment_failed", metadata: {} }, "emp-1"),
    ).toBeNull();
  });

  it("opens the day instead for another person, a link or an impossible date", () => {
    const day = { pathname: "/(tabs)/team", params: { date: "2026-10-05" } };
    expect(
      resolveAlertNativeRoute(
        { type: "schedule_note_published", metadata: { date: "2026-10-05", empId: "emp-9" } },
        "emp-1",
      ),
    ).toEqual(day);
    expect(
      resolveAlertNativeRoute(
        { type: "schedule_note_published", metadata: { date: "2026-10-05", empId: "emp-1" } },
        "emp-1",
      ),
    ).toEqual(ownShift("2026-10-05"));
    expect(
      resolveAlertNativeRoute(
        {
          type: "schedule_note_published",
          metadata: { date: "2026-10-05", actionUrl: "/schedule?date=2026-10-05" },
        },
        "emp-1",
      ),
    ).toEqual(day);
    expect(
      resolveAlertNativeRoute(
        { type: "schedule_note_published", metadata: { date: "2026-13-45" } },
        "emp-1",
      )?.pathname,
    ).toBe("/(tabs)/team");
  });
});
