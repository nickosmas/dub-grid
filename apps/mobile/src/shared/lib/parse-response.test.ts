import {
  mobileBootstrapResponseSchema,
  mobileNotificationsResponseSchema,
  mobileOrgScheduleResponseSchema,
  mobileOrgStatusResponseSchema,
  mobilePeopleResponseSchema,
  mobilePersonResponseSchema,
  mobilePersonOrgRoleResponseSchema,
  mobileShiftRequestHistoryResponseSchema,
} from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { parseResponse } from "./parse-response";

const ID = "95d4c7f2-6b2e-4818-b47b-7d8f99879174";
const OTHER_ID = "0b0e8a44-0d2e-4a3b-9d59-3c1f1e6f7a10";

const alert = (id: string, extra: object = {}) => ({
  id,
  type: "shift_change",
  channel: "in_app",
  category: "schedule",
  priority: "normal",
  title: "t",
  message: "m",
  metadata: {},
  readAt: null,
  archivedAt: null,
  createdAt: "2026-12-28T10:00:00Z",
  ...extra,
});
const alerts = (...notifications: object[]) => ({
  unreadCount: 2,
  notifications,
  nextCursor: null,
});

const person = (id: string, extra: object = {}) => ({
  id,
  firstName: "A",
  lastName: "B",
  phone: "",
  email: "",
  status: "active",
  focusAreaIds: [],
  ...extra,
});

const presentation = { label: "D", startTime: "07:00", endTime: "15:00" };
const cell = { kind: "worked", segments: [{ shiftId: 1, jobId: 1, position: 0 }] };
const entry = (extra: object = {}) => ({
  employeeId: ID,
  employeeName: "A B",
  date: "2026-12-28",
  state: cell,
  presentation,
  publishedAt: null,
  publishedByName: null,
  ...extra,
});
const schedule = (...entries: object[]) => ({
  range: { startDate: "2026-12-28", endDate: "2026-12-28" },
  entries,
});

const request = (id: string, extra: object = {}) => ({
  id,
  orgId: ID,
  type: "pickup",
  status: "approved",
  requesterEmpId: ID,
  requesterName: "A B",
  requesterShiftDate: "2026-12-28",
  requesterState: cell,
  requesterPresentation: presentation,
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  absenceTypeId: null,
  parentRequestId: null,
  adminUserId: null,
  adminNote: null,
  expiresAt: "2026-12-28T10:00:00Z",
  resolvedAt: null,
  createdAt: "2026-12-28T10:00:00Z",
  updatedAt: "2026-12-28T10:00:00Z",
  ...extra,
});

describe("parseResponse", () => {
  it("drops only the alert it can't read", () => {
    const page = parseResponse(
      mobileNotificationsResponseSchema,
      alerts(alert(ID, { type: "from_the_future" }), alert(OTHER_ID)),
    );
    expect(page.notifications.map(({ id }) => id)).toEqual([OTHER_ID]);
    expect(page.unreadCount).toBe(2);
  });

  it("keeps an alert whose priority it doesn't know", () => {
    const page = parseResponse(
      mobileNotificationsResponseSchema,
      alerts(alert(ID, { priority: "urgent" })),
    );
    expect(page.notifications[0]?.priority).toBe("normal");
  });

  it("still refuses a malformed answer", () => {
    expect(() =>
      parseResponse(mobileNotificationsResponseSchema, alerts(alert(ID, { title: 4 }))),
    ).toThrow();
    expect(() =>
      parseResponse(mobileNotificationsResponseSchema, alerts(alert(ID, { type: 4 }))),
    ).toThrow();
    expect(() =>
      parseResponse(mobilePersonOrgRoleResponseSchema, {
        success: false,
        result: "unchanged",
        person: person(ID),
      }),
    ).toThrow();
  });

  it("never lets an unknown role or setting grant anything", () => {
    const denied = Object.fromEntries(
      Object.keys(mobileBootstrapResponseSchema.shape.permissions.shape).map((key) => [key, false]),
    );
    const bootstrap = parseResponse(mobileBootstrapResponseSchema, {
      user: { id: ID, email: null, firstName: null, lastName: null },
      currentOrg: {
        id: ID,
        name: "Org",
        slug: "org",
        timezone: null,
        shiftDisplayMode: "icons",
        labels: { focusArea: "a", certification: "b", role: "c", department: "d" },
        openShiftVisibility: { coverageGap: "everyone", calloff: "matched" },
        featureFlags: {},
      },
      memberships: [
        {
          id: ID,
          name: "Org",
          slug: "org",
          orgRole: "owner",
          platformRole: "engineer",
          isCurrent: true,
        },
      ],
      effectiveRole: "owner",
      permissions: denied,
      linkedEmployee: { id: ID, firstName: "A", lastName: "B", status: "on_leave" },
      absenceTypes: [],
      focusAreas: [],
      departments: [
        { id: 1, name: "New", abbr: "N", type: "remote" },
        { id: 2, name: "Care", abbr: "C", type: "scheduled" },
      ],
      unreadNotificationCount: 0,
    });
    expect(bootstrap.effectiveRole).toBe("user");
    expect(bootstrap.memberships[0]).toMatchObject({ orgRole: "user", platformRole: "none" });
    expect(Object.values(bootstrap.permissions)).not.toContain(true);
    expect(bootstrap.currentOrg.shiftDisplayMode).toBe("name");
    expect(bootstrap.currentOrg.openShiftVisibility).toEqual({
      coverageGap: "hidden",
      calloff: "matched",
    });
    expect(bootstrap.linkedEmployee?.status).toBe("inactive");
    expect(bootstrap.departments.map(({ id }) => id)).toEqual([2]);
  });

  it("drops a person with an unknown status from the list, and still opens their page", () => {
    const people = [person(ID, { status: "on_leave" }), person(OTHER_ID)];
    expect(parseResponse(mobilePeopleResponseSchema, { people }).people).toHaveLength(1);
    expect(parseResponse(mobilePersonResponseSchema, { person: people[0] }).person.status).toBe(
      "inactive",
    );
  });

  it("keeps a shift whose change it can't describe, and drops a cell it can't read", () => {
    const { entries } = parseResponse(
      mobileOrgScheduleResponseSchema,
      schedule(
        entry({ change: { kind: "moved", previousPresentation: null } }),
        entry({
          change: {
            kind: "modified",
            previousPresentation: null,
            shiftChange: {
              kind: "single",
              date: "2026-12-28",
              before: {
                items: [
                  {
                    kind: "break",
                    label: null,
                    status: "same",
                    title: [],
                    detail: [],
                    plain: "",
                    minutes: null,
                    breakBefore: null,
                    bar: null,
                  },
                ],
                totalMinutes: null,
              },
              after: { items: [], totalMinutes: null },
              barScale: null,
            },
          },
        }),
        entry({ state: { ...cell, kind: "standby" } }),
      ),
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]?.change).toBeNull();
    expect(entries[1]?.change?.kind).toBe("modified");
    expect(entries[1]?.change?.shiftChange).toBeUndefined();
  });

  it("drops an unknown request, and only the unknown step of a known one", () => {
    const step = (kind: string) => ({ kind, at: "2026-12-28", by: "teammate", name: null });
    const { requests } = parseResponse(mobileShiftRequestHistoryResponseSchema, {
      requests: [
        request(ID, { history: [step("asked"), step("reminded")] }),
        request(OTHER_ID, { status: "paused" }),
      ],
      nextCursor: null,
    });
    expect(requests.map(({ id }) => id)).toEqual([ID]);
    expect(requests[0]?.history).toEqual([{ ...step("asked"), by: null }]);
  });

  it("reads an unknown billing state as unavailable", () => {
    const status = parseResponse(mobileOrgStatusResponseSchema, {
      state: "on_hold",
      isLocked: true,
      trialGraceEndsAt: null,
      orgRole: "owner",
    });
    expect(status).toMatchObject({ state: "unavailable", isLocked: true, orgRole: "user" });
  });
});
