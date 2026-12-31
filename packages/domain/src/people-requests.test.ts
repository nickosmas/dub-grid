import { describe, expect, it } from "vitest";
import {
  canAnswerPeopleRequest,
  describePastPeopleRequest,
  describePeopleRequestAsk,
  describePeopleRequestChanges,
  describePeopleRequestConfirmation,
  describePeopleRequestDay,
  describePeopleRequestSentence,
  describePeopleRequestSteps,
  formatPeopleRequestMoment,
  peopleRequestNeedsReading,
  peopleRequestNote,
  peopleRequestsWaitingOn,
  requestedFullName,
  type PeopleRequestLike,
} from "./people-requests";

const name: PeopleRequestLike = {
  type: "profile_update",
  status: "pending",
  requesterUserId: "priya",
  requesterName: "Priya Nair",
  requestedChanges: { lastName: "Raman" },
  currentValues: { firstName: "Priya", lastName: "Nair" },
  requestNote: "I got married.",
  resolverUserId: null,
  resolverName: null,
  resolvedAt: null,
  cancelledAt: null,
  createdAt: "2026-12-30T00:12:00Z",
  updatedAt: "2026-12-30T00:12:00Z",
};
const deletion: PeopleRequestLike = {
  ...name,
  type: "account_deletion",
  requesterUserId: "marcus",
  requesterName: "Marcus Bell",
  requestedChanges: {},
  createdAt: "2026-12-28T18:00:00Z",
};
const ZONE = "America/Los_Angeles";
const NOW = new Date("2026-12-30T20:00:00Z");

describe("what an account request asks for", () => {
  it("names the whole new name, even when only one part changes", () => {
    expect(requestedFullName(name)).toBe("Priya Raman");
    expect(describePeopleRequestAsk(name)).toBe("Change name to Priya Raman");
    expect(describePeopleRequestSentence(name)).toBe("asked to change their name to Priya Raman");
  });

  it("spells out everything it changes besides the name, and asks to be read first", () => {
    const more = {
      ...name,
      requestedChanges: {
        lastName: "Raman",
        certificationId: 3,
        roleIds: [1, 9],
        focusAreaIds: [],
      },
    };
    const references = {
      certifications: [{ id: 3, name: "RN" }],
      focusAreas: [],
      roles: [{ id: 1, name: "Charge" }],
      departments: [],
    };
    expect(describePeopleRequestChanges(more, references)).toEqual([
      { label: "Certification", value: "RN" },
      { label: "Schedule areas", value: "None" },
      { label: "Roles", value: "Charge, No longer in use" },
    ]);
    expect(describePeopleRequestChanges(name, references)).toEqual([]);
    expect([more, deletion, name].map(peopleRequestNeedsReading)).toEqual([true, true, false]);
  });

  it("says an account deletion in plain words", () => {
    expect(describePeopleRequestAsk(deletion)).toBe("Delete their account");
    expect(describePeopleRequestSentence(deletion)).toBe("asked to delete their account");
  });

  it("leaves nothing out when a request changes more than a name", () => {
    const more = {
      ...name,
      requestedChanges: { lastName: "Raman", roleIds: [1], focusAreaIds: [2] },
    };
    expect(describePeopleRequestAsk(more)).toBe(
      "Change name to Priya Raman, schedule areas and roles",
    );
    expect(describePeopleRequestConfirmation(more, "approve")).toMatchObject({
      title: "Approve Priya Nair's profile change?",
      message: "This changes their name to Priya Raman, schedule areas and roles right away.",
    });
  });

  it("says what came of it", () => {
    expect(describePastPeopleRequest({ ...name, status: "approved" })).toBe(
      "Name changed to Priya Raman",
    );
    expect(describePastPeopleRequest({ ...name, status: "rejected" })).toBe(
      "Asked to change name to Priya Raman",
    );
    expect(describePastPeopleRequest({ ...deletion, status: "approved" })).toBe("Account deleted");
    expect(describePastPeopleRequest({ ...deletion, status: "cancelled" })).toBe(
      "Asked to delete their account",
    );
  });

  it("shows only the person's own words as their note", () => {
    expect(peopleRequestNote(name)).toBe("I got married.");
    expect(
      peopleRequestNote({ requestNote: "Account deletion requested from mobile profile." }),
    ).toBeNull();
    expect(peopleRequestNote({ requestNote: "  " })).toBeNull();
  });
});

describe("who answers", () => {
  const manager = { userId: "omar", canManageEmployees: true, isSuperAdmin: false };
  const superAdmin = { ...manager, isSuperAdmin: true };

  it("leaves account deletions to Super Admins", () => {
    expect(canAnswerPeopleRequest(name, manager)).toBe(true);
    expect(canAnswerPeopleRequest(deletion, manager)).toBe(false);
    expect(canAnswerPeopleRequest(deletion, superAdmin)).toBe(true);
    expect(canAnswerPeopleRequest(name, { ...manager, canManageEmployees: false })).toBe(false);
  });

  it("never lets anyone answer their own, or one already answered", () => {
    expect(canAnswerPeopleRequest(name, { ...superAdmin, userId: "priya" })).toBe(false);
    expect(canAnswerPeopleRequest({ ...name, status: "approved" }, superAdmin)).toBe(false);
  });

  it("lists what waits on them, the longest waiting first", () => {
    expect(peopleRequestsWaitingOn([name, deletion], superAdmin)).toEqual([deletion, name]);
    expect(peopleRequestsWaitingOn([name, deletion], manager)).toEqual([name]);
  });
});

describe("answering", () => {
  it("says what each answer does", () => {
    expect(describePeopleRequestConfirmation(name, "approve")).toEqual({
      title: "Approve Priya Nair's name change?",
      message: "Their name changes to Priya Raman right away.",
      confirmLabel: "Approve",
      destructive: false,
    });
    expect(describePeopleRequestConfirmation(name, "reject")).toMatchObject({
      title: "Decline Priya Nair's name change?",
      message: "Their name stays Priya Nair.",
    });
    expect(describePeopleRequestConfirmation(deletion, "approve")).toMatchObject({
      title: "Delete Marcus Bell's account?",
      confirmLabel: "Delete account",
      destructive: true,
    });
    expect(describePeopleRequestConfirmation(deletion, "reject").message).toBe(
      "Their account stays as it is.",
    );
  });
});

describe("a request's steps", () => {
  it("names who asked and who answered, in the organization's time", () => {
    const answered: PeopleRequestLike = {
      ...name,
      status: "rejected",
      resolverUserId: "omar",
      resolverName: "Omar Haddad",
      resolvedAt: "2026-12-30T17:30:00Z",
    };
    expect(describePeopleRequestSteps(answered, null, ZONE, NOW)).toEqual([
      { title: "Priya Nair asked", when: "Dec 29, 4:12 PM", changedShifts: false },
      { title: "Omar Haddad declined it", when: "Dec 30, 9:30 AM", changedShifts: false },
    ]);
    expect(describePeopleRequestSteps(answered, "omar", ZONE, NOW)[1]?.title).toBe(
      "You declined it",
    );
    expect(
      describePeopleRequestSteps({ ...answered, resolverName: null }, null, ZONE, NOW)[1]?.title,
    ).toBe("Declined");
  });

  it("says who took it back", () => {
    const canceled: PeopleRequestLike = {
      ...name,
      status: "cancelled",
      cancelledAt: "2026-12-30T18:00:00Z",
    };
    expect(describePeopleRequestSteps(canceled, null, ZONE, NOW)[1]).toMatchObject({
      title: "Priya Nair canceled it",
      when: "Dec 30, 10:00 AM",
    });
  });

  it("adds the year only for another year", () => {
    expect(formatPeopleRequestMoment("2025-12-30T00:12:00Z", ZONE, NOW)).toBe(
      "Dec 29, 2025, 4:12 PM",
    );
  });

  it("names a near day, and otherwise its date", () => {
    expect(describePeopleRequestDay("2026-12-30T17:00:00Z", ZONE, NOW)).toBe("today");
    // 4:12 PM on Dec 29 where the organization is.
    expect(describePeopleRequestDay(name.createdAt, ZONE, NOW)).toBe("yesterday");
    expect(describePeopleRequestDay("2026-12-26T18:00:00Z", ZONE, NOW)).toBe("Dec 26");
    expect(describePeopleRequestDay("2025-12-26T18:00:00Z", ZONE, NOW)).toBe("Dec 26, 2025");
  });
});
