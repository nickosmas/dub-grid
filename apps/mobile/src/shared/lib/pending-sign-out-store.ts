import type { Session } from "@supabase/supabase-js";
import { getStoredValue, removeStoredValue, setStoredValue } from "./local-storage";
import type { StoredPushDevice } from "./session";

const PENDING_SIGN_OUT_KEY = "dubgrid-mobile-pending-sign-out";

/** A sign-out the server hasn't heard of. Its tokens are only used to end that session. */
export interface PendingSignOut {
  session: {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    expires_in: number;
    token_type: string;
    user: { id: string };
  };
  device: StoredPushDevice | null;
}

export async function loadPendingSignOut(): Promise<PendingSignOut | null> {
  const raw = await getStoredValue(PENDING_SIGN_OUT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingSignOut;
  } catch {
    await clearPendingSignOut();
    return null;
  }
}

export async function savePendingSignOut(
  session: Session,
  device: StoredPushDevice | null,
): Promise<void> {
  const pending: PendingSignOut = {
    session: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at ?? 0,
      expires_in: session.expires_in,
      token_type: session.token_type,
      user: { id: session.user.id },
    },
    device,
  };
  await setStoredValue(PENDING_SIGN_OUT_KEY, JSON.stringify(pending), { deviceOnly: true });
}

export async function clearPendingSignOut(): Promise<void> {
  await removeStoredValue(PENDING_SIGN_OUT_KEY);
}
