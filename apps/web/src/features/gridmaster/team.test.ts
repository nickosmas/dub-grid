import { describe, expect, it } from "vitest";
import { hidesBilling, opensPortal } from "./team";

describe("opensPortal", () => {
  const nobody = { isGridmaster: false, isImpersonating: false, teamRole: null };

  it("is true for the Owner and every team role at home", () => {
    expect(opensPortal({ ...nobody, isGridmaster: true })).toBe(true);
    expect(opensPortal({ ...nobody, teamRole: "support" })).toBe(true);
  });

  it("is false inside an organization, viewed or impersonated", () => {
    expect(opensPortal({ ...nobody, isGridmaster: true, isImpersonating: true })).toBe(false);
    expect(opensPortal({ ...nobody, teamRole: "support", isImpersonating: true })).toBe(false);
  });

  it("is false for everyone else", () => {
    expect(opensPortal(nobody)).toBe(false);
  });
});

describe("hidesBilling", () => {
  it("keeps billing from Support in a view, and from nobody else", () => {
    expect(hidesBilling({ isImpersonating: true, teamRole: "support" })).toBe(true);
    expect(hidesBilling({ isImpersonating: true, teamRole: "owner" })).toBe(false);
    expect(hidesBilling({ isImpersonating: true, teamRole: null })).toBe(false);
    expect(hidesBilling({ isImpersonating: false, teamRole: "support" })).toBe(false);
  });
});
