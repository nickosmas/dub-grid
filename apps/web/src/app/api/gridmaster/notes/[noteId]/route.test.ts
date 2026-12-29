// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  readNote: vi.fn(),
  changeNote: vi.fn(),
  deleteNote: vi.fn(),
  finishFollowUp: vi.fn(),
  canFollowUp: vi.fn(),
  log: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({}) }));
vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: h.auth,
  platformForbiddenResponse: () => NextResponse.json({}, { status: 403 }),
}));
vi.mock("@/app/api/gridmaster/_lib/audit", () => ({ writeGridmasterAuditLog: h.log }));
vi.mock("@/features/gridmaster/server/notes", async (original) => ({
  ...(await original<typeof import("@/features/gridmaster/server/notes")>()),
  readNote: h.readNote,
  changeNote: h.changeNote,
  deleteNote: h.deleteNote,
  finishFollowUp: h.finishFollowUp,
  canFollowUp: h.canFollowUp,
}));

import { DELETE, PATCH, PUT } from "./route";

const NOTE = "0d73e000-0000-4000-8000-000000000001";
const HOLDER = "0d73e000-0000-4000-8000-000000000002";
const context = { params: Promise.resolve({ noteId: NOTE }) };
const request = (method: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/gridmaster/notes/${NOTE}`, {
    method,
    body: body ? JSON.stringify(body) : undefined,
  });
const as = (id: string, role = "support") =>
  h.auth.mockResolvedValue({ user: { id }, access: [role] });

beforeEach(() => {
  vi.clearAllMocks();
  as("someone");
  h.finishFollowUp.mockResolvedValue(true);
  h.readNote.mockResolvedValue({
    id: NOTE,
    org_id: "org-1",
    user_id: null,
    body: "A secret",
    created_by: "writer",
    assigned_to: null,
    organizations: { name: "Harbor House" },
  });
});

describe("one private note", () => {
  it("is as private as the page it is on", async () => {
    as("someone", "security");
    expect((await PATCH(request("PATCH"), context)).status).toBe(403);
    expect(h.finishFollowUp).not.toHaveBeenCalled();
  });

  it("is changed or deleted only by its writer or a lead", async () => {
    const input = { body: "New", followUp: null };
    expect((await PUT(request("PUT", input), context)).status).toBe(403);
    expect((await DELETE(request("DELETE"), context)).status).toBe(403);
    as("writer");
    expect((await PUT(request("PUT", input), context)).status).toBe(200);
    as("lead", "administrator");
    expect((await DELETE(request("DELETE"), context)).status).toBe(200);
  });

  it("refuses to hand a follow-up to someone who can't open the page", async () => {
    as("writer");
    h.canFollowUp.mockResolvedValue(false);
    const followUp = { assignedTo: HOLDER, dueOn: "2027-01-04" };
    expect((await PUT(request("PUT", { body: "New", followUp }), context)).status).toBe(409);
    expect(h.changeNote).not.toHaveBeenCalled();
  });

  it("is never quoted in the activity log", async () => {
    expect((await PATCH(request("PATCH"), context)).status).toBe(200);
    expect(h.log).toHaveBeenCalledOnce();
    expect(JSON.stringify(h.log.mock.calls[0]![0].details)).not.toContain("secret");
  });
});
