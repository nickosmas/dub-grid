// @vitest-environment node
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ access: vi.fn(), config: vi.fn(), send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/platform-team", () => ({ readLivePlatformAccess: mocks.access }));
vi.mock("@/features/mobile/server/invitation-email", () => ({
  getInvitationEmailConfig: mocks.config,
}));
vi.mock("@/lib/resend", () => ({ sendResendEmail: mocks.send }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

import { acceptTeamInvitation, findTeamInvitation, sendTeamInvitation } from "./team-invitations";

type Row = { user_id: string; email: string; token_hash: string; expires_at: string };
const PERSON = { userId: "member-1", email: "jordan@example.com" };
const PASSWORD = "Correct-Horse-9";

let row: Row | null;
let user: { email: string; last_sign_in_at: string | null };
const setPassword = vi.fn();

/** The one table, with the filters the module uses. */
function fakeDb(): SupabaseClient {
  const query = (removes: boolean) => {
    const tests: ((candidate: Row) => boolean)[] = [];
    const chain = {
      select: () => chain,
      eq: (column: keyof Row, value: string) => (
        tests.push((entry) => entry[column] === value),
        chain
      ),
      gt: (column: keyof Row, value: string) => (
        tests.push((entry) => entry[column] > value),
        chain
      ),
      maybeSingle: async () => {
        const found = row && tests.every((test) => test(row!)) ? row : null;
        if (found && removes) row = null;
        return { data: found, error: null };
      },
    };
    return chain;
  };
  return {
    from: () => ({
      select: () => query(false),
      delete: () => query(true),
      upsert: async (next: Row, options?: { ignoreDuplicates?: boolean }) => {
        if (!row || !options?.ignoreDuplicates) row = next;
        return { error: null };
      },
    }),
    auth: {
      admin: {
        getUserById: async () => ({ data: { user }, error: null }),
        updateUserById: setPassword,
      },
    },
  } as unknown as SupabaseClient;
}

async function invite(): Promise<string> {
  await sendTeamInvitation(fakeDb(), { ...PERSON, sentBy: "owner-1" });
  const { html } = mocks.send.mock.lastCall![0] as { html: string };
  return /\/auth\/join\?token=([A-Za-z0-9_-]{43})"/.exec(html)![1]!;
}

beforeEach(() => {
  vi.resetAllMocks();
  row = null;
  user = { email: PERSON.email, last_sign_in_at: null };
  mocks.access.mockResolvedValue(["support"]);
  mocks.config.mockResolvedValue({ apiKey: "key", from: "DubGrid <hi@example.com>" });
  setPassword.mockResolvedValue({ error: null });
});

describe("an invitation to the DubGrid team", () => {
  it("keeps only a hash of the emailed token, for 72 hours", async () => {
    const token = await invite();
    expect(row!.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(row)).not.toContain(token);
    const hours = (Date.parse(row!.expires_at) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThanOrEqual(72);
  });

  it("sets the password once", async () => {
    const token = await invite();
    expect(await findTeamInvitation(fakeDb(), token)).toEqual(PERSON);
    expect(await acceptTeamInvitation(fakeDb(), token, PASSWORD)).toEqual(PERSON);
    expect(setPassword).toHaveBeenCalledWith(PERSON.userId, { password: PASSWORD });
    expect(await acceptTeamInvitation(fakeDb(), token, PASSWORD)).toBeNull();
    expect(setPassword).toHaveBeenCalledOnce();
  });

  it("sets it once when the link is used twice at the same moment", async () => {
    const token = await invite();
    const results = await Promise.all([
      acceptTeamInvitation(fakeDb(), token, PASSWORD),
      acceptTeamInvitation(fakeDb(), token, "Another-Horse-9"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(setPassword).toHaveBeenCalledOnce();
  });

  it("stops working once a newer one is sent", async () => {
    const first = await invite();
    const second = await invite();
    expect(await findTeamInvitation(fakeDb(), first)).toBeNull();
    expect(await findTeamInvitation(fakeDb(), second)).toEqual(PERSON);
  });

  it.each([
    ["it ran out", () => (row!.expires_at = "2020-01-01T00:00:00.000Z")],
    ["they left the team or were deactivated", () => mocks.access.mockResolvedValue([])],
    ["they have signed in", () => (user.last_sign_in_at = "2026-12-01T00:00:00Z")],
    ["their email changed", () => (user.email = "someone@example.com")],
  ])("sets no password when %s", async (_why, change) => {
    const token = await invite();
    change();
    expect(await acceptTeamInvitation(fakeDb(), token, PASSWORD)).toBeNull();
    expect(setPassword).not.toHaveBeenCalled();
  });

  it("stays good when the password couldn't be set", async () => {
    const token = await invite();
    setPassword.mockResolvedValueOnce({ error: new Error("down") });
    await expect(acceptTeamInvitation(fakeDb(), token, PASSWORD)).rejects.toThrow("down");
    expect(await acceptTeamInvitation(fakeDb(), token, PASSWORD)).toEqual(PERSON);
  });

  it("says when the email didn't go out", async () => {
    mocks.config.mockResolvedValue(null);
    expect(await sendTeamInvitation(fakeDb(), { ...PERSON, sentBy: "owner-1" })).toBe(false);
  });
});
