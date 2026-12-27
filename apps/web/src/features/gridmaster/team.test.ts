import { describe, expect, it } from "vitest";
import { hidesBilling, opensPortal } from "./team";

describe("opensPortal", () => {
  const nobody = { isGridmaster: false, isImpersonating: false, teamAccess: [] };

  it("is true for the Owner and every team role at home", () => {
    expect(opensPortal({ ...nobody, isGridmaster: true })).toBe(true);
    expect(opensPortal({ ...nobody, teamAccess: ["support"] })).toBe(true);
  });

  it("is false inside an organization, viewed or impersonated", () => {
    expect(opensPortal({ ...nobody, isGridmaster: true, isImpersonating: true })).toBe(false);
    expect(opensPortal({ ...nobody, teamAccess: ["support"], isImpersonating: true })).toBe(false);
  });

  it("is false for everyone else", () => {
    expect(opensPortal(nobody)).toBe(false);
  });
});

describe("hidesBilling", () => {
  it("keeps billing from Support in a view, and from nobody else", () => {
    expect(hidesBilling({ isImpersonating: true, viewerAccess: ["support"] })).toBe(true);
    expect(hidesBilling({ isImpersonating: true, viewerAccess: ["owner"] })).toBe(false);
    expect(hidesBilling({ isImpersonating: true, viewerAccess: ["support", "billing"] })).toBe(
      false,
    );
    expect(hidesBilling({ isImpersonating: true, viewerAccess: [] })).toBe(false);
    expect(hidesBilling({ isImpersonating: false, viewerAccess: ["support"] })).toBe(false);
  });
});
