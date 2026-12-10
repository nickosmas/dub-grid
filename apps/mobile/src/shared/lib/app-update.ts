import { useSyncExternalStore } from "react";
import { ApiResponseError } from "@dubgrid/api-client";
import { MOBILE_UPDATE_REQUIRED_CODE } from "@dubgrid/contracts";

let required = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Whether the server refused this app's version (status 426). */
export function isAppUpdateRequiredError(error: unknown): boolean {
  if (!(error instanceof ApiResponseError) || error.status !== 426) return false;
  const payload = error.payload as { code?: unknown } | null;
  return payload?.code === MOBILE_UPDATE_REQUIRED_CODE;
}

export function reportAppUpdateRequired(): void {
  if (required) return;
  required = true;
  emit();
}

export function clearAppUpdateRequired(): void {
  if (!required) return;
  required = false;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdateRequired(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => required,
    () => required,
  );
}
