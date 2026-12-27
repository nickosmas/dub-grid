import { describe, expect, it } from "vitest";
import type { GridmasterPersonRecord } from "../person-record";
import { personRecordFor } from "./person-record-view";

const record = {
  account: { userId: "u1", email: "robin@example.com" },
  profile: { termsVersion: "2", termsAcceptedAt: "2026-01-01" },
  termsAcceptances: [{ version: "2" }],
  cookieConsents: [{ version: "1" }],
  liveImpersonation: null,
  loginLock: { locked: true },
  security: { calendarFeeds: [] },
  sessions: [{ id: "s1" }],
  organizations: [
    {
      orgId: "o1",
      membership: { orgRole: "admin", adminPermissions: { canEditShifts: true } },
      employees: [{ id: "e1" }],
      invitations: [{ id: "i1" }],
    },
  ],
  actors: {},
} as unknown as GridmasterPersonRecord;

describe("personRecordFor", () => {
  it("gives the Owner the whole record", () => {
    expect(personRecordFor(["owner"], record)).toEqual(record);
  });

  it("gives Support the staff record without devices, consent or permissions", () => {
    const seen = personRecordFor(["support"], record);
    expect(seen.loginLock).toEqual({ locked: true });
    expect(seen.organizations[0].employees).toHaveLength(1);
    expect(seen.organizations[0].membership?.adminPermissions).toBeNull();
    expect(seen.sessions).toBeNull();
    expect(seen.security).toBeNull();
    expect(seen.termsAcceptances).toEqual([]);
    expect(seen.cookieConsents).toEqual([]);
    expect(seen.profile?.termsVersion).toBeNull();
  });

  it("gives Security devices and access without the staff record", () => {
    const seen = personRecordFor(["security"], record);
    expect(seen.sessions).toHaveLength(1);
    expect(seen.organizations[0].membership?.adminPermissions).not.toBeNull();
    expect(seen.organizations[0].employees).toEqual([]);
    expect(seen.organizations[0].invitations).toEqual([]);
  });

  it("gives a role with no business in a person's record nothing personal", () => {
    const seen = personRecordFor(["billing"], record);
    expect(seen.sessions).toBeNull();
    expect(seen.organizations[0].employees).toEqual([]);
  });
});
