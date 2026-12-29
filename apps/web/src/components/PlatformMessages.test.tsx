import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ perms: {} as Record<string, unknown>, inSandbox: false }));
vi.mock("@/hooks", () => ({
  usePermissions: () => state.perms,
  useIsInSandbox: () => state.inSandbox,
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));

import PlatformMessages from "./PlatformMessages";

const fetchMock = vi.fn();
const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlatformMessages />
    </QueryClientProvider>,
  );

describe("messages under the header", () => {
  beforeEach(() => {
    sessionStorage.clear();
    state.perms = { orgId: "org-1" };
    state.inSandbox = false;
    fetchMock.mockReset().mockImplementation(async () =>
      Response.json({
        messages: [
          { id: "m-1", body: "DubGrid is offline Sunday at 2:00 AM." },
          { id: "m-2", body: "Reports are faster." },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  it("close one at a time", async () => {
    draw();
    await screen.findByText("Reports are faster.");
    fireEvent.click(screen.getAllByRole("button")[0]!);
    await waitFor(() => expect(screen.queryByText(/offline Sunday/)).toBeNull());
    expect(screen.getByText("Reports are faster.")).toBeInTheDocument();
  });

  it("stay out of Practice Mode and View as a User", () => {
    state.inSandbox = true;
    draw();
    state.inSandbox = false;
    state.perms = { orgId: "org-1", isUserViewActive: true };
    draw();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
