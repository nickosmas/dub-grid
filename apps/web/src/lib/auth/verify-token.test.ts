// @vitest-environment node
import { NextRequest } from "next/server";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: async () => true }));

import { requireAuthenticatedUser } from "@/lib/api-auth";
import { requireMobileAuth, resetMobileAuthMemoForTests } from "@/features/mobile/server/auth";
import {
  resetSupabaseJwksCache,
  TokenVerificationUnavailableError,
  verifyAccessToken,
} from "./verify-token";

const SUPABASE_URL = "https://project.supabase.co";
const UNCONFIRMED = "We couldn't confirm you're signed in. Try again in a moment.";

async function signingKey() {
  const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: "key-1", alg: "ES256", use: "sig" };
  const sign = (expiresAt: string | number = "5m", kid = "key-1") =>
    new SignJWT({ sub: "user-1", role: "authenticated", session_id: "session-1" })
      .setProtectedHeader({ alg: "ES256", kid })
      .setIssuer(`${SUPABASE_URL}/auth/v1`)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime(expiresAt)
      .sign(privateKey);
  return { jwk, sign };
}

type Key = Awaited<ReturnType<typeof signingKey>>;

// Only the keyset fetch is stubbed; jose is real, so its own errors are what
// tell a refused token from one nobody could check.
describe("a token that can't be checked is not a refused one", () => {
  const fetchMock = vi.fn();
  let key: Key;

  beforeEach(async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test-only");
    vi.stubEnv("SUPABASE_JWKS", "");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    getUser.mockReset();
    resetSupabaseJwksCache();
    resetMobileAuthMemoForTests();
    key = await signingKey();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetSupabaseJwksCache();
  });

  const request = (token: string) =>
    new NextRequest("http://localhost/api/test", { headers: { Authorization: `Bearer ${token}` } });

  async function answers(token: string) {
    const results = [
      await requireAuthenticatedUser(request(token)),
      await requireMobileAuth(request(token)),
    ];
    return Promise.all(
      results.map(async (result) => {
        if (!("response" in result)) throw new Error("the token was admitted");
        const { error } = (await result.response.json()) as { error: string };
        return { status: result.response.status, error };
      }),
    );
  }

  it.each([
    [
      "the keys time out",
      () => fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError")),
    ],
    ["the network fails", () => fetchMock.mockRejectedValue(new TypeError("fetch failed"))],
    [
      "the key endpoint errors",
      () => fetchMock.mockImplementation(async () => new Response("", { status: 502 })),
    ],
    [
      "the key endpoint answers with something else",
      () => fetchMock.mockImplementation(async () => new Response("<html>")),
    ],
    [
      "the keyset is malformed",
      () => fetchMock.mockImplementation(async () => Response.json({ keys: "none" })),
    ],
  ])("answers 503 on web and mobile when %s", async (_case, arrange) => {
    arrange();
    const token = await key.sign();

    await expect(verifyAccessToken(token)).rejects.toBeInstanceOf(
      TokenVerificationUnavailableError,
    );
    const unconfirmed = { status: 503, error: UNCONFIRMED };
    expect(await answers(token)).toEqual([unconfirmed, unconfirmed]);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("can't check a token when Supabase isn't configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    await expect(verifyAccessToken(await key.sign())).rejects.toBeInstanceOf(
      TokenVerificationUnavailableError,
    );
  });

  it.each([
    ["an expired token", (own: Key) => own.sign(Math.floor(Date.now() / 1000) - 60)],
    ["a bad signature", async () => (await signingKey()).sign()],
    ["a key Supabase doesn't list", (own: Key) => own.sign("5m", "unknown")],
    ["a malformed token", async () => "not-a-jwt"],
  ])("answers 401 on web and mobile for %s", async (_case, createToken) => {
    fetchMock.mockImplementation(async () => Response.json({ keys: [key.jwk] }));
    const token = await createToken(key);

    await expect(verifyAccessToken(token)).resolves.toBeNull();
    expect((await answers(token)).map(({ status }) => status)).toEqual([401, 401]);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("asks again once the keys can be reached", async () => {
    const token = await key.sign();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(verifyAccessToken(token)).rejects.toThrow();

    fetchMock.mockImplementation(async () => Response.json({ keys: [key.jwk] }));
    await expect(verifyAccessToken(token)).resolves.toMatchObject({ userId: "user-1" });
  });
});
