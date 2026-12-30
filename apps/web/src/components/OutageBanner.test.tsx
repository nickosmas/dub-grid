import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ALL_ON = {
  stripe: true,
  email: true,
  reports: true,
  csvImport: true,
  csvExport: true,
  printing: true,
};
const state = vi.hoisted(() => ({
  flags: {} as Record<string, boolean>,
  perms: {} as Record<string, boolean>,
  inSandbox: false,
}));

vi.mock("@/hooks", () => ({
  usePermissions: () => state.perms,
  useIsInSandbox: () => state.inSandbox,
  useCanSeeBilling: (isSuperAdmin: boolean) => isSuperAdmin,
}));

vi.mock("@/hooks/useClientFeatureFlags", () => ({ useClientFeatureFlags: () => state.flags }));

import OutageBanner from "./OutageBanner";

describe("OutageBanner", () => {
  beforeEach(() => {
    state.flags = { ...ALL_ON };
    state.perms = { isSuperAdmin: true };
    state.inSandbox = false;
  });
  afterEach(cleanup);

  it("stays away while everything works, and from people the outage doesn't affect", () => {
    const { rerender } = render(<OutageBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    state.flags = { ...ALL_ON, stripe: false };
    state.perms = {};
    rerender(<OutageBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("hides in Practice Mode and in View as a User", () => {
    state.flags = { ...ALL_ON, email: false };
    state.inSandbox = true;
    const { rerender } = render(<OutageBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    state.inSandbox = false;
    state.perms = { isSuperAdmin: true, isUserViewActive: true };
    rerender(<OutageBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("tells staff about what they use too", () => {
    state.perms = {};
    for (const [feature, says] of [
      ["printing", "Printing is unavailable"],
      ["csvExport", "Exports are unavailable"],
      ["email", "Email isn't sending"],
    ]) {
      state.flags = { ...ALL_ON, [feature!]: false };
      const { unmount } = render(<OutageBanner />);
      expect(screen.getByRole("status").textContent).toContain(says);
      unmount();
    }
  });

  it("names everything that is off and can't be closed", () => {
    state.flags = { ...ALL_ON, email: false, stripe: false };
    render(<OutageBanner />);
    expect(screen.getByRole("status").textContent).toContain("Billing and email are unavailable");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
