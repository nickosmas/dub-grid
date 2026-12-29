import { router } from "expo-router";
import { replaceAuthSession } from "../providers/AuthSessionProvider";
import { getAccessTokenExpiry } from "./access-token";
import { disablePushToken, signOutMobileSessions } from "./api";
import { clearSavedStepUpPassword } from "./biometric-step-up";
import { clearQueryCache } from "./query-persistence";
import { loadStoredPushDevice, saveStoredPushRegistration } from "./session";
import { getSupabaseClient } from "./supabase";

let activeReset: Promise<void> | null = null;
const LOCAL_RESET_STEP_TIMEOUT_MS = 5_000;

async function settleWithin(promise: Promise<unknown>): Promise<void> {
  await Promise.race([
    promise.catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, LOCAL_RESET_STEP_TIMEOUT_MS)),
  ]);
}

/**
 * Tell the server to stop pushing to this device. Without it, a signed-out
 * device keeps receiving the previous user's notifications until someone else
 * signs in on it and the token row is reassigned.
 *
 * This needs a still-valid access token, so callers that sign out themselves
 * must call it **before** `signOut()`. `handleExpiredMobileSession` runs it for
 * the paths where it owns the sign-out. Always best-effort: the 401 recovery
 * path has no usable token and simply no-ops.
 */
export async function disablePushForCurrentDevice(): Promise<void> {
  // Forgotten first, so the next sign-in registers again even when the
  // request below never lands.
  try {
    await saveStoredPushRegistration(null);
  } catch {
    // Storage failing must not block sign-out either.
  }
  try {
    const {
      data: { session },
    } = await getSupabaseClient().auth.getSession();
    const accessToken = session?.access_token;
    if (!accessToken) return;

    const storedDevice = await loadStoredPushDevice();
    if (!storedDevice) return;

    await disablePushToken(accessToken, storedDevice);
  } catch {
    // Never block sign-out on push cleanup.
  }
}

/**
 * Record this device's sign-out in DubGrid while its token is still readable,
 * so a copy of the token stops working now rather than when it expires.
 * Best-effort, like push cleanup: it must never trap anyone signed in.
 */
export async function revokeCurrentMobileSession(): Promise<void> {
  try {
    const {
      data: { session },
    } = await getSupabaseClient().auth.getSession();
    if (!session?.access_token) return;
    await signOutMobileSessions(session.access_token, { scope: "local" });
  } catch {
    // The local sign-out still runs.
  }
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

export async function handleExpiredMobileSession(options?: {
  skipSignOut?: boolean;
}): Promise<void> {
  if (activeReset) {
    return activeReset;
  }

  activeReset = (async () => {
    if (!options?.skipSignOut) {
      // Only meaningful while the session is still live, which is exactly the
      // case we still own. `skipSignOut` callers have already signed out, so
      // they are responsible for calling `disablePushForCurrentDevice` first.
      await settleWithin(disablePushForCurrentDevice());
      await settleWithin(revokeCurrentMobileSession());
    }

    clearQueryCache();
    // Every way out ends here, a password change included.
    await settleWithin(clearSavedStepUpPassword());

    if (!options?.skipSignOut) {
      try {
        await settleWithin(getSupabaseClient().auth.signOut({ scope: "local" }));
      } catch {
        // Ignore local sign-out failures during forced session recovery.
      }
    }

    replaceAuthSession(null);
    router.replace("/(auth)/login");
  })().finally(() => {
    activeReset = null;
  });

  return activeReset;
}
