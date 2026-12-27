import { describe, expect, it } from "vitest";
import type { ClientFeatureFlags } from "@/lib/feature-flags";
import { describeOutage } from "./feature-outage";

const ON: ClientFeatureFlags = {
  stripe: true,
  email: true,
  csvImport: true,
  csvExport: true,
  reports: true,
  printing: true,
};
const EVERYTHING = { canSeeBilling: true, canManageStaff: true, canOpenReports: true };
const NOTHING = { canSeeBilling: false, canManageStaff: false, canOpenReports: false };

describe("describeOutage", () => {
  it("says nothing while everything works", () => {
    expect(describeOutage(ON, EVERYTHING)).toBeNull();
  });

  it("tells only the people who use the feature", () => {
    const off = { ...ON, stripe: false, email: false, reports: false, csvImport: false };
    expect(describeOutage(off, NOTHING)).toBeNull();
    expect(describeOutage(off, { ...NOTHING, canSeeBilling: true })?.features).toEqual(["stripe"]);
    expect(describeOutage(off, { ...NOTHING, canOpenReports: true })?.features).toEqual([
      "reports",
    ]);
    expect(describeOutage(off, { ...NOTHING, canManageStaff: true })?.features).toEqual([
      "email",
      "csvImport",
    ]);
  });

  it("leaves exports and printing to their own buttons", () => {
    expect(describeOutage({ ...ON, csvExport: false, printing: false }, EVERYTHING)).toBeNull();
  });

  it("says what still works when one thing is off", () => {
    expect(describeOutage({ ...ON, email: false }, EVERYTHING)?.message).toBe(
      "Email isn't sending right now, and we're working to fix it. You can still add staff and invite them later.",
    );
  });

  it("names several in one sentence", () => {
    expect(describeOutage({ ...ON, email: false, stripe: false }, EVERYTHING)?.message).toBe(
      "Billing and email are unavailable right now. We're working to bring them back.",
    );
    expect(
      describeOutage({ ...ON, email: false, stripe: false, csvImport: false }, EVERYTHING)?.message,
    ).toBe(
      "Billing, email and importing staff are unavailable right now. We're working to bring them back.",
    );
  });
});
