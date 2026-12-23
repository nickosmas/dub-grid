import { useEffect, useSyncExternalStore } from "react";
import { loadNotificationsAsk } from "../../../shared/lib/session";
import { shouldOfferNotificationsStep } from "./notifications-ask";
import { getPromptPermissionState } from "./push-permission";

/**
 * Whether Turn on notifications comes before Home, decided before the app
 * opens: the sign-in waits for it beside bootstrap, and the launch splash
 * stays up until it is known. Decided after the app opened, the step faded in
 * over a Home already on screen (owner, 2026-12-22).
 */
const decided = new Map<string, boolean>();
const pending = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Never rejects: a failed read skips the step rather than hold the app. */
export function decideNotificationsStep(userId: string): Promise<boolean> {
  const known = decided.get(userId);
  if (known !== undefined) return Promise.resolve(known);
  const inFlight = pending.get(userId);
  if (inFlight) return inFlight;
  const decision: Promise<boolean> = Promise.all([
    getPromptPermissionState(),
    loadNotificationsAsk(),
  ])
    .then(([permission, records]) => shouldOfferNotificationsStep(permission, records[userId]))
    .catch(() => false)
    .then((offer) => {
      if (pending.get(userId) === decision) {
        pending.delete(userId);
        decided.set(userId, offer);
        notify();
      }
      return offer;
    });
  pending.set(userId, decision);
  return decision;
}

/** The step was answered: it doesn't come back this launch. */
export function settleNotificationsStep(userId: string) {
  pending.delete(userId);
  decided.set(userId, false);
  notify();
}

/** Signed out: the next sign-in reads the device afresh. */
export function forgetNotificationsStepDecisions() {
  pending.clear();
  decided.clear();
  notify();
}

function read(userId: string | null): boolean | undefined {
  return userId ? decided.get(userId) : undefined;
}

/** `undefined` until decided; starts deciding when nothing has yet. */
export function useNotificationsStepDecision(userId: string | null): boolean | undefined {
  const decision = useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => read(userId),
  );
  useEffect(() => {
    if (userId) void decideNotificationsStep(userId);
  }, [userId]);
  return decision;
}
