import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformTeamRole } from "@dubgrid/authz";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/ThemeToggleButton", () => ({ default: () => null }));

import { PortalHeader } from "./PortalHeader";
import { TestPortal } from "./portal-test-utils";

const assign = vi.fn();
const originalLocation = window.location;
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function openMenu(role: PlatformTeamRole) {
  render(
    <TestPortal role={role} start={{ page: "home" }}>
      {(place) => <PortalHeader start={{ page: "home" }} place={place} onSignOut={vi.fn()} />}
    </TestPortal>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Account menu/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign },
  });
});
afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.unstubAllGlobals();
});

describe("PortalHeader's sample organization", () => {
  it.each(["owner", "support", "operations", "engineering"] as const)(
    "is offered to %s",
    (role) => {
      openMenu(role);
      expect(screen.getByRole("menuitem", { name: "Sample organization" })).toBeInTheDocument();
    },
  );

  it.each(["security", "billing"] as const)("is not offered to %s", (role) => {
    openMenu(role);
    expect(screen.getByRole("menuitem", { name: "Profile" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Sample organization" })).toBeNull();
  });

  it("opens at once, and asks first only when it is open somewhere else", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(409, { code: "SANDBOX_OPEN_ELSEWHERE" }))
      .mockResolvedValueOnce(answer(200, { success: true }));
    vi.stubGlobal("fetch", fetchMock);
    openMenu("support");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sample organization" }));

    fireEvent.click(await screen.findByRole("button", { name: "Open here instead" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/schedule"));
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body as string))).toEqual([
      { action: "enter", sample: true, replaceExisting: false },
      { action: "enter", sample: true, replaceExisting: true },
    ]);
  });

  it("says so when it can't open", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(500, {})));
    openMenu("support");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sample organization" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "We couldn't open the sample organization. Try again.",
      ),
    );
    expect(assign).not.toHaveBeenCalled();
  });
});
