// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  rows: [] as unknown[],
  asked: {} as Record<string, unknown>,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api-auth", () => ({ requireAuthenticatedUserWithClaims: h.auth }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      select: () => chain,
      is: () => chain,
      gt: () => chain,
      in: (column: string, value: unknown) => ((h.asked[column] = value), chain),
      eq: (column: string, value: unknown) => ((h.asked[column] = value), chain),
      order: async () => ({ data: h.rows, error: null }),
    };
    return chain;
  },
}));

import { GET } from "./route";

const read = async () =>
  (await GET(new NextRequest("http://localhost/api/platform-messages?orgId=other"))).json();

describe("messages someone is shown", () => {
  beforeEach(() => {
    h.asked = {};
    h.rows = [
      { id: "all", body: "To all", every_organization: true, platform_message_organizations: [] },
      {
        id: "ours",
        body: "To us",
        every_organization: false,
        platform_message_organizations: [{ org_id: "org-1" }],
      },
      { id: "theirs", body: "No", every_organization: false, platform_message_organizations: [] },
    ];
  });

  it("are those for every organization or their own, by their session alone", async () => {
    h.auth.mockResolvedValue({ claims: { org_id: "org-1", org_role: "user" } });
    expect(await read()).toEqual({
      messages: [
        { id: "all", body: "To all" },
        { id: "ours", body: "To us" },
      ],
    });
    expect(h.asked).toEqual({
      audience: ["everyone"],
      "platform_message_organizations.org_id": "org-1",
    });
  });

  it("are none outside an organization", async () => {
    h.auth.mockResolvedValue({ claims: {} });
    expect(await read()).toEqual({ messages: [] });
  });
});
