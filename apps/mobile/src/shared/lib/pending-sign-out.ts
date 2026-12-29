import { ApiResponseError } from "@dubgrid/api-client";
import { AppState } from "react-native";
import { disablePushToken, signOutMobileSessions } from "./api";
import { subscribeToNetworkState } from "./network-state-source";
import {
  clearPendingSignOut,
  loadPendingSignOut,
  savePendingSignOut,
} from "./pending-sign-out-store";
import { loadStoredSession } from "./stored-session";
import { createSeededSupabaseClient } from "./supabase";

/** The server never gave an answer about this session, so asking again later can work. */
export function isUnansweredRequest(error: unknown): boolean {
  if (!(error instanceof ApiResponseError)) return true;
  return error.status >= 500 || error.status === 408 || error.status === 429;
}

let activeFinish: Promise<void> | null = null;

async function finish(): Promise<void> {
  const pending = await loadPendingSignOut();
  if (!pending) return;

  const { auth } = createSeededSupabaseClient(pending.session);
  const { data, error } = await auth.getSession();
  if (error?.name === "AuthRetryableFetchError") return;
  if (!data.session) {
    // Refused: the session has already ended.
    await clearPendingSignOut();
    return;
  }
  const token = data.session.access_token;
  // Renewing used up the stored refresh token, so another try needs the new one.
  if (token !== pending.session.access_token) {
    await savePendingSignOut(data.session, pending.device);
  }

  try {
    // Someone signed in since registers this phone for themselves, and turning
    // the token off now would turn off theirs.
    if (pending.device && !(await loadStoredSession())) {
      await disablePushToken(token, pending.device).catch((failure: unknown) => {
        if (isUnansweredRequest(failure)) throw failure;
      });
    }
    await signOutMobileSessions(token, { scope: "local" });
  } catch (failure) {
    if (isUnansweredRequest(failure)) return;
  }
  await clearPendingSignOut();
  await auth.signOut({ scope: "local" });
}

/** Tells the server about a sign-out it missed, if there is one. Never throws. */
export function finishPendingSignOut(): Promise<void> {
  activeFinish ??= finish()
    .catch(() => undefined)
    .finally(() => {
      activeFinish = null;
    });
  return activeFinish;
}

/** Called once at launch: tries now, on every reconnect and on each return to the app. */
export function startPendingSignOutRetries(): void {
  void finishPendingSignOut();
  subscribeToNetworkState((state) => {
    if (state.isInternetReachable ?? state.isConnected) void finishPendingSignOut();
  });
  AppState.addEventListener("change", (state) => {
    if (state === "active") void finishPendingSignOut();
  });
}
