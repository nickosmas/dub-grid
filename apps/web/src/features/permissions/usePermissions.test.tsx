import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPerms } from "@dubgrid/authz";
import { usePermissions } from "./usePermissions";

const { fetchAccountPermissions, token } = vi.hoisted(() => ({
  fetchAccountPermissions: vi.fn(),
  token: `e30.${btoa(JSON.stringify({ sub: "owner-1", platform_role: "gridmaster" }))}.sig`,
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "owner-1" },
    session: { access_token: token },
    isLoading: false,
  }),
}));
vi.mock("@/features/account/client", () => ({
  fetchAccountPermissions,
  refreshBrowserSession: vi.fn(),
}));
vi.mock("./permissionsRealtime", () => ({ acquirePermissionsSubscription: () => () => {} }));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("usePermissions team role", () => {
  beforeEach(() => fetchAccountPermissions.mockReset());

  it("is the signed-in account's role in the portal", async () => {
    fetchAccountPermissions.mockResolvedValue({
      permissions: buildPerms("gridmaster", null, false),
    });
    const { result } = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.teamAccess).toEqual(["owner"]);
  });

  it("is absent while impersonating, so the member's own app is shown", async () => {
    fetchAccountPermissions.mockResolvedValue({
      permissions: { ...buildPerms("user", "org-1", false), isImpersonating: true },
    });
    const { result } = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isImpersonating).toBe(true);
    expect(result.current.teamAccess).toEqual([]);
  });
});
