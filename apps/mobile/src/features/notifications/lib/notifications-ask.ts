import type { NotificationsAskRecord } from "../../../shared/lib/session";
import type { PushPermissionState } from "./push-permission";

/**
 * Whether the step after sign-in shows: once per person per device, and only
 * while the OS can still show its prompt. A phone that already answered, or
 * one with no prompt to show, skips it without a trace.
 */
export function shouldOfferNotificationsStep(
  permission: PushPermissionState,
  record: NotificationsAskRecord | undefined,
): boolean {
  return permission === "undetermined" && record == null;
}

/**
 * Whether a first request earns the one re-ask: only for someone who chose
 * Not now, once ever, and only while notifications are still off.
 */
export function shouldReaskForNotifications(
  permission: PushPermissionState,
  record: NotificationsAskRecord | undefined,
): boolean {
  if (record?.answer !== "later" || record.reasked) return false;
  return permission === "undetermined" || permission === "denied";
}

/** What the person's answer to the OS prompt is kept as. */
export function toAskAnswer(permission: PushPermissionState): NotificationsAskRecord["answer"] {
  if (permission === "granted") return "allowed";
  if (permission === "denied") return "denied";
  return "later";
}
