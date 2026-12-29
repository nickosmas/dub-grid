import { beforeEach, describe, expect, it, vi } from "vitest";

const disablePushToken = vi.fn();
const signOutMobileSessions = vi.fn();
const loadStoredPushDevice = vi.fn();
const getSession = vi.fn();
const signOut = vi.fn();
const refreshSession = vi.fn();
const replaceAuthSession = vi.fn();
const routerReplace = vi.fn();
const queryClientClear = vi.fn();
const clearSavedStepUpPassword = vi.fn();

vi.mock("./biometric-step-up", () => ({
  clearSavedStepUpPassword: (...args: unknown[]) => clearSavedStepUpPassword(...args),
}));

vi.mock("expo-router", () => ({
  router: { replace: (...args: unknown[]) => routerReplace(...args) },
}));

vi.mock("../providers/AuthSessionProvider", () => ({
  replaceAuthSession: (...args: unknown[]) => replaceAuthSession(...args),
}));

vi.mock("./api", () => ({
  disablePushToken: (...args: unknown[]) => disablePushToken(...args),
  signOutMobileSessions: (...args: unknown[]) => signOutMobileSessions(...args),
}));

vi.mock("./query-client", () => ({
  queryClient: { clear: (...args: unknown[]) => queryClientClear(...args) },
}));

const saveStoredPushRegistration = vi.fn();

vi.mock("./session", () => ({
  loadStoredPushDevice: (...args: unknown[]) => loadStoredPushDevice(...args),
  saveStoredPushRegistration: (...args: unknown[]) => saveStoredPushRegistration(...args),
}));

vi.mock("./supabase", () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: (...args: unknown[]) => getSession(...args),
      signOut: (...args: unknown[]) => signOut(...args),
      refreshSession: (...args: unknown[]) => refreshSession(...args),
    },
  }),
}));

const savePendingSignOut = vi.fn();
vi.mock("./pending-sign-out-store", () => ({
  savePendingSignOut: (...args: unknown[]) => savePendingSignOut(...args),
}));
vi.mock("./pending-sign-out", () => ({
  isUnansweredRequest: (error: unknown) => !(error instanceof ApiResponseError),
}));

const loadStoredSession = vi.fn();
const removeStoredSession = vi.fn();
vi.mock("./stored-session", () => ({
  loadStoredSession: () => loadStoredSession(),
  removeStoredSession: () => removeStoredSession(),
}));

const stopPushOnDevice = vi.fn();
vi.mock("../../features/notifications/lib/push-permission", () => ({
  stopPushOnDevice: () => stopPushOnDevice(),
}));

import { ApiResponseError } from "@dubgrid/api-client";
import {
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
  handleRejectedMobileToken,
} from "./auth-reset";

const STORED_SESSION = { access_token: "token-123", refresh_token: "refresh" };
const DEVICE = { expoPushToken: "ExponentPushToken[abc]", platform: "ios" as const };

describe("auth-reset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ data: { session: { access_token: "token-123" } } });
    loadStoredPushDevice.mockResolvedValue(DEVICE);
    disablePushToken.mockResolvedValue(undefined);
    signOut.mockResolvedValue({ error: null });
    signOutMobileSessions.mockResolvedValue({ success: true });
    clearSavedStepUpPassword.mockResolvedValue(undefined);
    loadStoredSession.mockResolvedValue(STORED_SESSION);
    removeStoredSession.mockResolvedValue(undefined);
    savePendingSignOut.mockResolvedValue(undefined);
    stopPushOnDevice.mockResolvedValue(undefined);
  });

  describe("disablePushForCurrentDevice", () => {
    it("revokes the stored device so a signed-out phone stops receiving pushes", async () => {
      await disablePushForCurrentDevice();

      expect(disablePushToken).toHaveBeenCalledWith("token-123", DEVICE);
    });

    it("no-ops when the session is already gone", async () => {
      getSession.mockResolvedValue({ data: { session: null } });

      await disablePushForCurrentDevice();

      expect(disablePushToken).not.toHaveBeenCalled();
    });

    // The next sign-in on this phone must register again, or its push row
    // stays disabled until the daily refresh.
    it("forgets the last registration even when the revoke cannot be sent", async () => {
      getSession.mockResolvedValue({ data: { session: null } });

      await disablePushForCurrentDevice();

      expect(saveStoredPushRegistration).toHaveBeenCalledWith(null);
    });

    it("no-ops when this device never registered for push", async () => {
      loadStoredPushDevice.mockResolvedValue(null);

      await disablePushForCurrentDevice();

      expect(disablePushToken).not.toHaveBeenCalled();
    });

    it("swallows a failing revoke so it can never block sign-out", async () => {
      disablePushToken.mockRejectedValue(new Error("offline"));

      await expect(disablePushForCurrentDevice()).resolves.toBe(false);
      expect(stopPushOnDevice).toHaveBeenCalled();
    });
  });

  describe("handleExpiredMobileSession", () => {
    it("revokes push, clears the cache, signs out and returns to login", async () => {
      await handleExpiredMobileSession();

      expect(disablePushToken).toHaveBeenCalled();
      expect(queryClientClear).toHaveBeenCalled();
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(replaceAuthSession).toHaveBeenCalledWith(null);
      expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
    });

    it("forgets the password saved behind biometrics, whoever signed out", async () => {
      await handleExpiredMobileSession();

      expect(clearSavedStepUpPassword).toHaveBeenCalledTimes(1);
    });

    it("records the revocation in DubGrid before the device drops its token", async () => {
      await handleExpiredMobileSession();

      expect(signOutMobileSessions).toHaveBeenCalledWith("token-123", { scope: "local" });
      expect(signOutMobileSessions.mock.invocationCallOrder[0]).toBeLessThan(
        signOut.mock.invocationCallOrder[0],
      );
    });

    it("still signs out locally when DubGrid can't be reached", async () => {
      signOutMobileSessions.mockRejectedValue(new Error("offline"));

      await handleExpiredMobileSession();

      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
    });

    it("keeps a sign-out the server never heard of, to send later", async () => {
      disablePushToken.mockRejectedValue(new Error("offline"));
      signOutMobileSessions.mockRejectedValue(new Error("offline"));

      await handleExpiredMobileSession();

      expect(savePendingSignOut).toHaveBeenCalledWith(STORED_SESSION, DEVICE);
      expect(removeStoredSession.mock.invocationCallOrder[0]).toBeLessThan(
        signOut.mock.invocationCallOrder[0]!,
      );
      expect(replaceAuthSession).toHaveBeenCalledWith(null);
    });

    it("keeps it too when the expired token couldn't be renewed", async () => {
      getSession.mockResolvedValue({
        data: { session: null },
        error: { name: "AuthRetryableFetchError" },
      });

      await handleExpiredMobileSession();

      expect(savePendingSignOut).toHaveBeenCalledWith(STORED_SESSION, DEVICE);
    });

    it("keeps nothing once the server answered, a refusal included", async () => {
      disablePushToken.mockRejectedValue(new ApiResponseError("no", 401, null));

      await handleExpiredMobileSession();

      expect(savePendingSignOut).not.toHaveBeenCalled();
      expect(removeStoredSession).not.toHaveBeenCalled();
    });

    it("de-dupes concurrent resets into a single teardown", async () => {
      await Promise.all([handleExpiredMobileSession(), handleExpiredMobileSession()]);

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(routerReplace).toHaveBeenCalledTimes(1);
    });

    it("still completes the reset when local sign-out throws", async () => {
      signOut.mockRejectedValue(new Error("nope"));

      await handleExpiredMobileSession();

      expect(replaceAuthSession).toHaveBeenCalledWith(null);
      expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
    });

    it("still returns to login when local sign-out never settles", async () => {
      vi.useFakeTimers();
      try {
        signOut.mockImplementation(() => new Promise(() => {}));

        const reset = handleExpiredMobileSession();
        await vi.advanceTimersByTimeAsync(5_000);
        await reset;

        expect(replaceAuthSession).toHaveBeenCalledWith(null);
        expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("handleRejectedMobileToken", () => {
    it("leaves a newer session alone when a stale request is rejected", async () => {
      getSession.mockResolvedValue({ data: { session: { access_token: "token-new" } } });

      await handleRejectedMobileToken("token-old");

      expect(signOut).not.toHaveBeenCalled();
      expect(queryClientClear).not.toHaveBeenCalled();
      expect(routerReplace).not.toHaveBeenCalled();
    });

    // A teardown already finished; a request that outlived it used to run
    // another and reset a login form the person had started (41d1).
    it("does nothing when no session remains", async () => {
      getSession.mockResolvedValue({ data: { session: null } });

      await handleRejectedMobileToken("token-123");

      expect(signOut).not.toHaveBeenCalled();
      expect(queryClientClear).not.toHaveBeenCalled();
      expect(routerReplace).not.toHaveBeenCalled();
    });

    it("still tears down when the session lookup itself failed", async () => {
      getSession.mockResolvedValue({ data: { session: null }, error: new Error("refresh failed") });

      await handleRejectedMobileToken("token-123");

      expect(queryClientClear).toHaveBeenCalled();
    });

    it("keeps the session when the refresh couldn't reach Supabase", async () => {
      getSession.mockResolvedValue({
        data: { session: null },
        error: Object.assign(new Error("Failed to fetch"), { name: "AuthRetryableFetchError" }),
      });

      await handleRejectedMobileToken("token-123");

      expect(signOut).not.toHaveBeenCalled();
      expect(queryClientClear).not.toHaveBeenCalled();
      expect(routerReplace).not.toHaveBeenCalled();
    });

    it("keeps the session when a slow refresh holds up the lookup", async () => {
      vi.useFakeTimers();
      try {
        getSession.mockImplementation(() => new Promise(() => {}));

        const handled = handleRejectedMobileToken("token-123");
        await vi.advanceTimersByTimeAsync(5_000);
        await handled;

        expect(signOut).not.toHaveBeenCalled();
        expect(queryClientClear).not.toHaveBeenCalled();
        expect(routerReplace).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    describe("on a phone whose clock runs slow (F-363)", () => {
      const EXPIRES_AT = 1_800_000_000;
      const token = `h.${Buffer.from(JSON.stringify({ sub: "u", exp: EXPIRES_AT })).toString("base64url")}.s`;
      const serverDate = (secondsAfterExpiry: number) =>
        new Date((EXPIRES_AT + secondsAfterExpiry) * 1000).toUTCString();

      beforeEach(() => {
        getSession.mockResolvedValue({ data: { session: { access_token: token } } });
      });

      it("renews a token the server's clock has expired", async () => {
        refreshSession.mockResolvedValue({ data: { session: {} }, error: null });
        await handleRejectedMobileToken(token, serverDate(60));
        expect(refreshSession).toHaveBeenCalledTimes(1);
        expect(queryClientClear).not.toHaveBeenCalled();
      });

      it("signs out when the session itself can't be renewed", async () => {
        refreshSession.mockResolvedValue({
          data: { session: null },
          error: { name: "AuthApiError" },
        });
        await handleRejectedMobileToken(token, serverDate(60));
        expect(queryClientClear).toHaveBeenCalled();
      });

      it("signs out, without renewing, when a token still in date is refused", async () => {
        await handleRejectedMobileToken(token, serverDate(-60));
        expect(refreshSession).not.toHaveBeenCalled();
        expect(queryClientClear).toHaveBeenCalled();
      });
    });

    it("tears down when the rejected token is the live one", async () => {
      getSession.mockResolvedValue({ data: { session: { access_token: "token-123" } } });

      await handleRejectedMobileToken("token-123");

      expect(queryClientClear).toHaveBeenCalled();
    });
  });
});
