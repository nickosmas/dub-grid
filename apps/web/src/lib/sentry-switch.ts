import { getSupabaseSecretKey, getSupabaseUrl } from "@/lib/supabase-keys";

/**
 * The Gridmaster's Error Reporting switch, for everything the SDK sends by
 * itself: uncaught errors, traces and logs. It reads the flag's row directly,
 * and only when there is something to send, because this also runs at the edge,
 * where the cached flag module can't. Unreadable counts as on.
 */
const TTL_MS = 30_000;
let enabled = true;
let checkedAt = 0;
let inFlight: Promise<boolean> | null = null;

async function readSwitch(): Promise<boolean> {
  const url = getSupabaseUrl();
  const key = getSupabaseSecretKey();
  if (!url || !key) return enabled;
  try {
    const response = await fetch(
      `${url}/rest/v1/platform_feature_flags?key=eq.sentry&select=enabled`,
      { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(2_000) },
    );
    if (!response.ok) return enabled;
    const rows = (await response.json()) as Array<{ enabled: boolean }>;
    return rows[0]?.enabled ?? true;
  } catch {
    return enabled;
  }
}

export async function errorReportingEnabled(): Promise<boolean> {
  if (Date.now() - checkedAt < TTL_MS) return enabled;
  inFlight ??= readSwitch().then((value) => {
    enabled = value;
    checkedAt = Date.now();
    inFlight = null;
    return value;
  });
  return inFlight;
}

/** The last answer, for a hook that can't wait; it refreshes for the next one. */
export function errorReportingEnabledNow(): boolean {
  void errorReportingEnabled();
  return enabled;
}
