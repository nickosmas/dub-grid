import { describe, expect, it } from "vitest";
import {
  activityRequestShiftName,
  buildDashboardActivity,
  describeMemberSignupActivity,
  describePublishActivity,
  describeShiftRequestActivity,
  summarizePublishChanges,
} from "./dashboard-activity";

describe("summarizePublishChanges", () => {
  it("folds per-cell changes into one phrase", () => {
    expect(
      summarizePublishChanges([
        { kind: "new" },
        { kind: "new" },
        { kind: "new" },
        { kind: "modified" },
        { kind: "deleted" },
        { kind: "deleted" },
      ]),
    ).toBe("3 shifts added, 1 updated, 2 removed");
  });

  it("names the unit on whichever kind comes first", () => {
    expect(summarizePublishChanges([{ kind: "new" }])).toBe("1 shift added");
    expect(summarizePublishChanges([{ kind: "modified" }, { kind: "deleted" }])).toBe(
      "1 shift updated, 1 removed",
    );
    expect(summarizePublishChanges([{ kind: "deleted" }, { kind: "deleted" }])).toBe(
      "2 shifts removed",
    );
  });

  it("falls back to the recorded count, then to no changes", () => {
    expect(summarizePublishChanges([], 12)).toBe("12 changes");
    expect(summarizePublishChanges([], 1)).toBe("1 change");
    expect(summarizePublishChanges([])).toBe("No shift changes");
    expect(summarizePublishChanges([], 0)).toBe("No shift changes");
  });
});

describe("describeShiftRequestActivity", () => {
  it("reads a pickup by shift and a swap by requester, with human statuses", () => {
    expect(
      describeShiftRequestActivity({
        type: "pickup",
        shiftName: "Day Shift",
        requesterName: "Alex Rivera",
        status: "pending_approval",
      }),
    ).toBe("Pickup request · Day Shift · Awaiting approval");
    expect(
      describeShiftRequestActivity({
        type: "pickup",
        shiftName: "Day Shift",
        focusAreaName: "East Wing",
        requesterName: "Alex Rivera",
        status: "open",
      }),
    ).toMatch(/^Pickup request · Day Shift · East Wing · /);
    expect(
      describeShiftRequestActivity({
        type: "swap",
        shiftName: "Day Shift",
        requesterName: "Alex Rivera",
        status: "approved",
      }),
    ).toBe("Swap request · Alex Rivera · Approved");
    expect(
      describeShiftRequestActivity({
        type: "calloff",
        shiftName: "Night",
        requesterName: "Sam Lee",
        status: "expired",
      }),
    ).toBe("Call-off request · Sam Lee · Expired");
  });
});

describe("describeMemberSignupActivity", () => {
  it("shows the role label, never the enum", () => {
    expect(describeMemberSignupActivity({ email: "jane@example.com", role: "super_admin" })).toBe(
      "New member · jane@example.com · Super Admin",
    );
    expect(describeMemberSignupActivity({ email: "kim@example.com", role: "user" })).toBe(
      "New member · kim@example.com · User",
    );
  });
});

describe("buildDashboardActivity", () => {
  const publish = {
    id: "p1",
    publishedAt: "2026-05-10T12:00:00.000Z",
    publishedBy: "profile-1",
    publisherName: "Jordan Lee",
    changes: [{ kind: "new" as const }],
  };
  const request = {
    id: "r1",
    type: "pickup",
    status: "open",
    createdAt: "2026-05-10T13:00:00.000Z",
    requesterEmpId: "emp-1",
    requesterName: "Alex Rivera",
    requesterPresentation: {
      label: "D/E",
      shiftName: null,
      segments: [{ shiftName: "Day Shift" }, { shiftName: "Evening Shift" }],
    },
  };
  const signup = {
    id: "s1",
    acceptedAt: "2026-05-10T11:00:00.000Z",
    email: "jane@example.com",
    role: "admin",
  };

  it("lists publishes, requests and sign-ups newest first, up to the cap", () => {
    const events = buildDashboardActivity({
      publishes: [publish],
      requests: [request],
      signups: [signup, { ...signup, id: "s2", acceptedAt: null }],
      viewer: null,
      maxItems: 2,
    });

    expect(events.map((event) => event.id)).toEqual(["req_r1", "pub_p1"]);
  });

  it("names every shift a request covers, and the viewer as You", () => {
    const [event] = buildDashboardActivity({
      publishes: [],
      requests: [request],
      signups: [],
      viewer: { userId: null, empId: "emp-1" },
      maxItems: 10,
    });

    expect(event?.description).toBe("Pickup request · Day Shift + Evening Shift · Open");
    expect(
      activityRequestShiftName({
        ...request,
        requesterPresentation: null,
        requesterShiftLabel: "D",
      }),
    ).toBe("D");
  });

  it("reads a publish with its publisher, the viewer, a hidden name, and a range", () => {
    expect(describePublishActivity(publish, null)).toBe(
      "Jordan Lee published the schedule · 1 shift added",
    );
    expect(describePublishActivity(publish, { userId: "profile-1", empId: null })).toBe(
      "You published the schedule · 1 shift added",
    );
    expect(
      describePublishActivity(
        { ...publish, publisherName: null, rangeLabel: "May 11 to May 17" },
        null,
      ),
    ).toBe("Schedule published for May 11 to May 17 · 1 shift added");
  });
});
