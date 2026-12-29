import { router } from "expo-router";
import { stopPushOnDevice } from "../../features/notifications/lib/push-permission";
import { replaceAuthSession } from "../providers/AuthSessionProvider";
import { getAccessTokenExpiry } from "./access-token";
import { disablePushToken, signOutMobileSessions } from "./api";
import { clearSavedStepUpPassword } from "./biometric-step-up";
import { isUnansweredRequest } from "./pending-sign-out";
import { savePendingSignOut } from "./pending-sign-out-store";
import { clearQueryCache } from "./query-persistence";
import { loadStoredPushDevice, saveStoredPushRegistration } from "./session";
import { loadStoredSession, removeStoredSession } from "./stored-session";
import { getSupabaseClient } from "./supabase";

let activeReset: Promise<void> | null = null;
const LOCAL_RESET_STEP_TIMEOUT_MS = 5_000;

async function settleWithin<T>(promise: Promise<T>): Promise<T | undefined> {
  return Promise.race([
    promise.catch(() => undefined),
    new Promise<undefined>((resolve) =>
      setTimeout(() => resolve(undefined), LOCAL_RESET_STEP_TIMEOUT_MS),
    ),
  ]);
}

/**
 * Sends one request with the live token. False only when the server never
 * answered, so it's worth sending again later.
 */
async function sendBeforeSignOut(
  request: (accessToken: string) => Promise<unknown>,
): Promise<boolean> {
  try {
    const {
      data: { session },
      error,
    } = await getSupabaseClient().auth.getSession();
    if (!session?.access_token) return error?.name !== "AuthRetryableFetchError";
    await request(session.access_token);
    return true;
  } catch (error) {
    return !isUnansweredRequest(error);
  }
}

/**
 * Tell the server to stop pushing to this device. Without it, a signed-out
 * device keeps receiving the previous user's notifications until someone else
 * signs in on it and the token row is reassigned.
 *
 * This needs a still-valid access token, so callers that sign out themselves
 * must call it **before** `signOut()`. `handleExpiredMobileSession` runs it for
 * the paths where it owns the sign-out. Always best-effort: the 401 recovery
 * path has no usable token and simply no-ops. False when the server never
 * answered.
 */
export async function disablePushForCurrentDevice(): Promise<boolean> {
  // Forgotten first, so the next sign-in registers again even when the
  // request below never lands.
  try {
    await saveStoredPushRegistration(null);
  } catch {
    // Storage failing must not block sign-out either.
  }
  void stopPushOnDevice().catch(() => undefined);
  const storedDevice = await loadStoredPushDevice().catch(() => null);
  if (!storedDevice) return true;
  return sendBeforeSignOut((accessToken) => disablePushToken(accessToken, storedDevice));
}

/**
 * Record this device's sign-out in DubGrid while its token is still readable,
 * so a copy of the token stops working now rather than when it expires.
 * Best-effort, like push cleanup: it must never trap anyone signed in.
 */
function revokeCurrentMobileSession(): Promise<boolean> {
  return sendBeforeSignOut((accessToken) => signOutMobileSessions(accessToken, { scope: "local" }));
}

/**
 * Tells the server this device is signing out. When it can't be reached, the
 * sign-out is kept to send once it can, and the stored session is removed here:
 * Supabase's own sign-out would first wait on renewing an expired token.
 */
async function reportSignOut(): Promise<void> {
  const session = await settleWithin(loadStoredSession());
  const device = await settleWithin(loadStoredPushDevice());
  const landed = await Promise.all([
    settleWithin(disablePushForCurrentDevice()),
    settleWithin(revokeCurrentMobileSession()),
  ]);
  if (!session || landed.every((answered) => answered === true)) return;
  await settleWithin(savePendingSignOut(session, device ?? null));
  await settleWithin(removeStoredSession());
}

/**
 * A phone whose clock runs slow never sees its token expire, so it sends one the
 * server already refuses (F-363). By the server's own clock that token only needs
 * renewing. A token still in date was refused for another reason, so it isn't.
 */
async function renewTokenExpiredByServerClock(
  token: string,
  serverDate: string | null,
): Promise<boolean> {
  const serverNow = serverDate ? Date.parse(serverDate) : Number.NaN;
  const expiresAt = getAccessTokenExpiry(token);
  if (Number.isNaN(serverNow) || expiresAt === null || expiresAt * 1000 > serverNow) return false;
  try {
    const result = await Promise.race([
      getSupabaseClient().auth.refreshSession(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), LOCAL_RESET_STEP_TIMEOUT_MS)),
    ]);
    // Timed out or couldn't reach Supabase: nothing says the session is gone.
    if (!result || result.error?.name === "AuthRetryableFetchError") return true;
    return Boolean(result.data.session);
  } catch {
    return false;
  }
}

/**
 * Tear down for a 401 only when the rejected token is still the one in use.
 * A request can outlive a refresh or an organization switch, and its late 401
 * used to sign out whichever session had replaced it (finding F-18). A stale
 * request now fails on its own; the live session stays.
 */
export async function handleRejectedMobileToken(
  rejectedToken: string,
  serverDate: string | null = null,
): Promise<void> {
  let liveToken: string | null = null;
  try {
    const result = await Promise.race([
      getSupabaseClient().auth.getSession(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), LOCAL_RESET_STEP_TIMEOUT_MS)),
    ]);
    // Known to hold no session: a teardown already finished, and a request
    // that outlived it must not run another, which reset a login form the
    // person had started (41d1). A lookup that failed (a refresh Supabase
    // could not complete) keeps the session in storage but reports none, so
    // only a clean answer counts.
    if (result && !result.error && !result.data.session) return;
    // Timed out: most likely a refresh waiting on a slow server, which proves
    // nothing. A token that is really refused is refused again next time.
    if (!result) return;
    // The refresh couldn't reach Supabase: the session is still stored and
    // will refresh once it can, so a bad connection never signs anyone out.
    // By name: the UI layers may not import supabase-js values directly.
    if (result.error?.name === "AuthRetryableFetchError") return;
    liveToken = result.data.session?.access_token ?? null;
  } catch {
    liveToken = null;
  }
  if (liveToken && liveToken !== rejectedToken) return;
  if (liveToken && (await renewTokenExpiredByServerClock(rejectedToken, serverDate))) return;
  await handleExpiredMobileSession();
}

export async function handleExpiredMobileSession(): Promise<void> {
  if (activeReset) {
    return activeReset;
  }

  activeReset = (async () => {
    await reportSignOut();

    clearQueryCache();
    // Every way out ends here, a password change included.
    await settleWithin(clearSavedStepUpPassword());

    try {
      await settleWithin(getSupabaseClient().auth.signOut({ scope: "local" }));
    } catch {
      // The device is signed out below whatever Supabase answers.
    }

    replaceAuthSession(null);
    router.replace("/(auth)/login");
  })().finally(() => {
    activeReset = null;
  });

  return activeReset;
}
