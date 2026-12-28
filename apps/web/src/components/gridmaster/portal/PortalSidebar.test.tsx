import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformTeamRole } from "@dubgrid/authz";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/ThemeToggleButton", () => ({ default: () => null }));

import { PortalSidebar } from "./PortalSidebar";
import type { PortalPlace } from "./navigation";
import { TestPortal } from "./portal-test-utils";

const assign = vi.fn();
const originalLocation = window.location;
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function FoldingSidebar({ place }: { place: PortalPlace }) {
  const [folded, setFolded] = useState(false);
  return (
    <PortalSidebar
      place={place}
      area="home"
      folded={folded}
      onFold={setFolded}
      search={<input type="search" aria-label="Search" />}
      onSignOut={vi.fn()}
    />
  );
}

function renderSidebar(role: PlatformTeamRole) {
  render(
    <TestPortal role={role} start={{ page: "home" }}>
      {(place) => <FoldingSidebar place={place} />}
    </TestPortal>,
  );
}

function openMenu(role: PlatformTeamRole) {
  renderSidebar(role);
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

describe("PortalSidebar", () => {
  it("folds to icons that keep their names, and searching opens it again", () => {
    renderSidebar("owner");
    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    expect(screen.queryByRole("searchbox")).toBeNull();
    const menu = screen.getByRole("navigation", { name: "Gridmaster" });
    expect(within(menu).getByRole("button", { name: "Organizations" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand menu" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByRole("button", { name: "Collapse menu" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });
});

describe("PortalSidebar's sample organization", () => {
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

    fireEvent.click(await screen.findByRole("button", { name: "Open here" }));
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
      expect(toastError).toHaveBeenCalledWith("Couldn't open your sample organization. Try again."),
    );
    expect(assign).not.toHaveBeenCalled();
  });
});
