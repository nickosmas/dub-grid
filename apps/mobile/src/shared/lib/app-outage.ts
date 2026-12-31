import { useSyncExternalStore } from "react";
import { ApiResponseError } from "@dubgrid/api-client";
import { MOBILE_APP_UNAVAILABLE_CODE } from "@dubgrid/contracts";

let unavailable = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (unavailable === next) return;
  unavailable = next;
  for (const listener of listeners) listener();
}

/** Whether the server answered that the phone app is switched off (status 503). */
export function isAppOutageError(error: unknown): boolean {
  if (!(error instanceof ApiResponseError) || error.status !== 503) return false;
  const payload = error.payload as { code?: unknown } | null;
  return payload?.code === MOBILE_APP_UNAVAILABLE_CODE;
}

export function reportAppOutage(): void {
  set(true);
}

export function clearAppOutage(): void {
  set(false);
}

export function isAppOutage(): boolean {
  return unavailable;
}

export function useAppOutage(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => unavailable,
    () => unavailable,
  );
}

/**
 * The schedule on the web, at the organization's own address when it is known.
 * A development backend on a local address has no organization addresses.
 */
export function webScheduleUrl(apiBaseUrl: string, orgSlug: string | null): string {
  const origin = apiBaseUrl.replace(/\/+$/, "");
  const match = /^(https:\/\/)(?:www\.)?([a-z0-9-]+\.[a-z]{2,})$/i.exec(origin);
  return match && orgSlug ? `${match[1]}${orgSlug}.${match[2]}/schedule` : `${origin}/login`;
}
