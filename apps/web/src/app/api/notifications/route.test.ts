import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuthenticatedUserWithClaims = vi.fn();
const rpc = vi.fn();
const from = vi.fn();

vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUserWithClaims: () => requireAuthenticatedUserWithClaims(),
  createRequestSupabaseClient: () => ({ rpc }),
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ from }) }));

import { GET, PATCH } from "./route";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SANDBOX_ID = "33333333-3333-4333-8333-333333333333";
const URL = "http://localhost/api/notifications";

function chain(result: Record<string, unknown>) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => resolve({ error: null, ...result }),
  };
  for (const method of ["select", "update", "eq", "is", "order", "range"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  return { builder, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: 4, error: null });
});

describe("the alerts bell in a test sandbox", () => {
  beforeEach(() => {
    requireAuthenticatedUserWithClaims.mockResolvedValue({
      user: { id: USER_ID },
      claims: { org_id: SANDBOX_ID, in_sandbox: true },
    });
  });

  it("counts the sandbox's alerts, not the real organization's", async () => {
    const { builder, calls } = chain({ count: 1 });
    from.mockReturnValue(builder);
    const response = await GET(new NextRequest(URL));
    await expect(response.json()).resolves.toMatchObject({ unreadCount: 1 });
    expect(calls).toContainEqual(["eq", "org_id", SANDBOX_ID]);
    expect(calls).toContainEqual(["eq", "user_id", USER_ID]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("marks only the sandbox's alerts read", async () => {
    const { builder, calls } = chain({});
    from.mockReturnValue(builder);
    const response = await PATCH(
      new NextRequest(URL, { method: "PATCH", body: JSON.stringify({ markAll: true }) }),
    );
    expect(response.status).toBe(200);
    expect(calls).toContainEqual(["eq", "org_id", SANDBOX_ID]);
    expect(calls).toContainEqual(["eq", "user_id", USER_ID]);
    expect(rpc).not.toHaveBeenCalled();
  });
});

it("reads the real inbox through the caller's own token", async () => {
  requireAuthenticatedUserWithClaims.mockResolvedValue({
    user: { id: USER_ID },
    claims: { org_id: "11111111-1111-4111-8111-111111111111" },
  });
  const response = await GET(new NextRequest(URL));
  await expect(response.json()).resolves.toMatchObject({ unreadCount: 4 });
  expect(from).not.toHaveBeenCalled();
});

it("shows none of the viewer's own alerts while they view an organization", async () => {
  requireAuthenticatedUserWithClaims.mockResolvedValue({
    user: { id: USER_ID },
    claims: { org_id: SANDBOX_ID, viewing_organization: true },
  });
  const response = await GET(new NextRequest(`${URL}?includeNotifications=1`));
  await expect(response.json()).resolves.toEqual({ unreadCount: 0, notifications: [] });
  expect(rpc).not.toHaveBeenCalled();
});
