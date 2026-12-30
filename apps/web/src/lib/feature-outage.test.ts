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
    const off = { ...ON, stripe: false, reports: false, csvImport: false };
    expect(describeOutage(off, NOTHING)).toBeNull();
    expect(describeOutage(off, { ...NOTHING, canSeeBilling: true })?.features).toEqual(["stripe"]);
    expect(describeOutage(off, { ...NOTHING, canOpenReports: true })?.features).toEqual([
      "reports",
    ]);
    expect(describeOutage(off, { ...NOTHING, canManageStaff: true })?.features).toEqual([
      "csvImport",
    ]);
  });

  it("tells everyone, staff included, about what everyone uses", () => {
    const off = { ...ON, email: false, csvExport: false, printing: false };
    expect(describeOutage(off, NOTHING)?.message).toBe(
      "Email, exports and printing are unavailable right now. We're working to bring them back.",
    );
    expect(describeOutage({ ...ON, printing: false }, NOTHING)?.message).toBe(
      "Printing is unavailable right now. We're working to bring it back.",
    );
  });

  it("says what still works when one thing is off", () => {
    expect(describeOutage({ ...ON, email: false }, EVERYTHING)?.message).toBe(
      "Email isn't sending right now, and we're working to fix it. Your alerts still arrive in the app.",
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
