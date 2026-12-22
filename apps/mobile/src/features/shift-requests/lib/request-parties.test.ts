import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { buildDayRoster, withRequestParties } from "./day-roster";
import { requestParties, requestPartyRoles } from "./request-parties";

type Presentation = MobileShiftRequest["requesterPresentation"];

function presentation(
  shiftId: number,
  shiftName: string,
  start: string,
  end: string,
): Presentation {
  return {
    label: shiftName,
    shiftName,
    focusAreaId: 2,
    focusAreaName: "ICU",
    displayFocusAreaName: "ICU",
    startTime: start,
    endTime: end,
    segments: [
      {
        shiftId,
        jobId: 1,
        shiftName,
        jobName: null,
        shiftStartTime: start,
        shiftEndTime: end,
        startTime: start,
        endTime: end,
        focusAreaId: 2,
        displayFocusAreaName: "ICU",
      },
    ],
  };
}

const worked = (shiftId: number) => ({
  kind: "worked" as const,
  segments: [{ shiftId, jobId: 1, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});

const EVENING = presentation(2, "Evening Shift", "15:30:00", "23:59:00");
const DAY = presentation(1, "Day Shift", "07:00:00", "15:30:00");

function request(overrides: Partial<MobileShiftRequest>): MobileShiftRequest {
  return {
    id: "r1",
    type: "pickup",
    status: "open",
    requesterEmpId: "emp-ava",
    requesterName: "Ava Stone",
    requesterShiftDate: "2026-12-06",
    requesterState: worked(2),
    requesterPresentation: EVENING,
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetState: null,
    targetPresentation: null,
    absenceTypeId: null,
    parentRequestId: null,
    createdAt: "2026-12-06T17:16:00.000Z",
    ...overrides,
  } as MobileShiftRequest;
}

const cover = { targetEmpId: "emp-dee", targetName: "Dee Park", absenceTypeId: 4 };

describe("requestPartyRoles", () => {
  it("names each side's part for every kind of request", () => {
    const roles = (overrides: Partial<MobileShiftRequest>) => requestPartyRoles(request(overrides));
    expect(roles({ type: "swap", targetEmpId: "emp-dee" })).toEqual({
      requester: "Swapping",
      target: "Swapping",
    });
    expect(roles({ type: "calloff" })).toEqual({ requester: "Calling off", target: null });
    expect(roles(cover)).toEqual({ requester: "Needs cover", target: "Covering" });
    expect(roles({ targetEmpId: "emp-dee" })).toEqual({
      requester: "Giving away",
      target: "Claiming",
    });
    expect(roles({ parentRequestId: "c1", targetEmpId: "emp-dee" })).toEqual({
      requester: "Called off",
      target: "Claiming",
    });
    expect(roles({})).toEqual({ requester: "Offering", target: null });
    expect(roles({ status: "pending_approval" })).toEqual({
      requester: "Volunteering",
      target: null,
    });
  });
});

describe("requestParties", () => {
  it("keeps your real name and color for your face when the row says You", () => {
    const [party] = requestParties(request({ ...cover, requesterAvatarColor: 5 }), "emp-ava");
    expect(party).toMatchObject({ name: "You", faceName: "Ava Stone", avatarColor: 5 });
  });

  it("lists only who works the shift: the asker, not whoever would cover it", () => {
    expect(requestParties(request(cover), "emp-ava")).toEqual([
      expect.objectContaining({ name: "You", role: "Needs cover", title: "Evening Shift" }),
    ]);
    expect(
      requestParties(request({ targetEmpId: "emp-dee", targetName: "Dee Park" }), null),
    ).toHaveLength(1);
  });

  it("leaves out a volunteer and the asker of a call-off's open shift", () => {
    expect(requestParties(request({ status: "pending_approval" }), null)).toEqual([]);
    expect(
      requestParties(request({ parentRequestId: "c1", targetEmpId: "emp-dee" }), null),
    ).toEqual([]);
  });

  it("puts a swap partner on their own day and shift", () => {
    const parties = requestParties(
      request({
        type: "swap",
        targetEmpId: "emp-dee",
        targetName: "Dee Park",
        targetShiftDate: "2026-12-08",
        targetState: worked(1),
        targetPresentation: DAY,
      }),
      null,
    );
    expect(parties.map((party) => [party.date, party.name, party.title])).toEqual([
      ["2026-12-06", "Ava Stone", "Evening Shift"],
      ["2026-12-08", "Dee Park", "Day Shift"],
    ]);
  });
});

describe("withRequestParties", () => {
  it("lists the request's people first on their shift, adding them if the schedule leaves them out", () => {
    const entry = (employeeId: string, employeeName: string) =>
      ({
        employeeId,
        employeeName,
        date: "2026-12-06",
        state: worked(2),
        presentation: EVENING,
      }) as Parameters<typeof buildDayRoster>[0][number];
    const roster = buildDayRoster([entry("emp-tom", "Tom Reyes")], "2026-12-06");
    const [evening] = withRequestParties(roster, requestParties(request(cover), "emp-ava"));
    expect(evening?.people.map((person) => [person.name, person.role ?? null])).toEqual([
      ["You", "Needs cover"],
      ["Tom Reyes", null],
    ]);
  });

  it("draws the request's shift when nobody else is on it", () => {
    const shifts = withRequestParties([], requestParties(request({ type: "calloff" }), null));
    expect(shifts).toMatchObject([
      { title: "Evening Shift", people: [{ name: "Ava Stone", role: "Calling off" }] },
    ]);
  });
});
