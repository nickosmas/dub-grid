// @vitest-environment node
import { buildPermissionContext } from "@dubgrid/authz";
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSelfServiceOrg = vi.fn();
vi.mock("@/app/api/shared/permissions", () => ({
  requireSelfServiceOrg: (...args: unknown[]) => requireSelfServiceOrg(...args),
}));

import { GET } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const get = (query: string) => GET(new NextRequest(`http://localhost/api/help?${query}`));
const signedInAs = (role: string) =>
  requireSelfServiceOrg.mockResolvedValue({
    orgId: ORG_ID,
    permissions: buildPermissionContext(role, ORG_ID),
  });

async function slugs(response: Response) {
  const { groups } = (await response.json()) as { groups: { pages: { slug: string }[] }[] };
  return groups.flatMap((group) => group.pages.map((page) => page.slug));
}

describe("GET /api/help", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns what the caller's own access allows, and is never stored", async () => {
    signedInAs("super_admin");
    const response = await get(`orgId=${ORG_ID}`);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await slugs(response)).toContain("billing");

    signedInAs("user");
    expect(await slugs(await get(`orgId=${ORG_ID}`))).not.toContain("billing");
  });

  it("sends a User none of the text they may not read", async () => {
    type Page = { slug: string; description: string };
    signedInAs("super_admin");
    const { groups } = (await (await get(`orgId=${ORG_ID}`)).json()) as {
      groups: { pages: Page[] }[];
    };
    signedInAs("user");
    const body = await (await get(`orgId=${ORG_ID}`)).text();
    const hidden = groups
      .flatMap((group) => group.pages)
      .filter(({ slug }) => !body.includes(`"slug":"${slug}"`));
    expect(hidden).toHaveLength(18);
    for (const { description } of hidden) expect(body).not.toContain(JSON.stringify(description));
    expect(body).not.toContain("Build schedule");
  });

  it("only narrows with View as a User", async () => {
    signedInAs("super_admin");
    const asUser = await slugs(await get(`orgId=${ORG_ID}&view=user`));
    signedInAs("user");
    expect(asUser).toEqual(await slugs(await get(`orgId=${ORG_ID}`)));
    expect((await get(`orgId=${ORG_ID}&view=super_admin`)).status).toBe(400);
  });

  it("refuses a caller the organization check refuses", async () => {
    requireSelfServiceOrg.mockResolvedValue({
      response: NextResponse.json({ error: "no" }, { status: 401 }),
    });
    const response = await get(`orgId=${ORG_ID}`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "no" });
  });

  it("refuses a request that names no organization", async () => {
    expect((await get("orgId=nope")).status).toBe(400);
    expect(requireSelfServiceOrg).not.toHaveBeenCalled();
  });
});
