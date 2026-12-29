import type { Session } from "@supabase/supabase-js";
import { getMobileEnvConfig } from "./env";
import { getStoredValue, removeStoredValue } from "./local-storage";

/** Supabase's own default, named here so the stored session can be read without a refresh. */
export function getAuthStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

/**
 * The session as stored, even with an expired token. `getSession()` answers
 * none while it can't renew one.
 */
export async function loadStoredSession(): Promise<Session | null> {
  try {
    const raw = await getStoredValue(getAuthStorageKey(getMobileEnvConfig().supabaseUrl));
    const session = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    return session?.access_token && session.refresh_token && session.user?.id
      ? (session as Session)
      : null;
  } catch {
    return null;
  }
}

export async function removeStoredSession(): Promise<void> {
  await removeStoredValue(getAuthStorageKey(getMobileEnvConfig().supabaseUrl));
}
