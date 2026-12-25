import { formatScheduleDateLabel, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { fmt12h } from "@/lib/utils";
import type { ShiftRequest } from "@/types";

const HOUR_MS = 3_600_000;

/** The longest note the server stores with a decision or a cancellation. */
export const REQUEST_NOTE_MAX_LENGTH = 1000;

/** A request runs until its shift, so before this its row's own date says enough. */
const TIME_LEFT_WINDOW_MS = 72 * HOUR_MS;

/** "3d left", "5h left", and "Under 1h left" once the deadline is near; null before. */
export function formatTimeLeft(expiresAt: string, now = Date.now()): string | null {
  const left = Date.parse(expiresAt) - now;
  if (left <= 0) return "Expired";
  if (left > TIME_LEFT_WINDOW_MS) return null;
  const hours = Math.floor(left / HOUR_MS);
  if (hours < 1) return "Under 1h left";
  return hours < 24 ? `${hours}h left` : `${Math.floor(hours / 24)}d left`;
}

/** "Expires Dec 20, 3:40 PM", behind the row's "3d left". */
export function formatExpiry(expiresAt: string, timeZone: string, now = Date.now()): string {
  const when = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(expiresAt));
  return `${Date.parse(expiresAt) <= now ? "Expired" : "Expires"} ${when}`;
}

/** The day and time something happened to a request: "Dec 7" and "8:10 AM". */
export function requestMomentParts(
  value: string,
  timeZone: string,
): { date: string; time: string } {
  const at = new Date(value);
  return {
    date: at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone }),
    time: at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }),
  };
}

/** "Dec 7 at 8:10 AM"; another year's day adds its year. */
export function formatRequestMoment(value: string, timeZone: string, now = new Date()): string {
  const { date, time } = requestMomentParts(value, timeZone);
  const year = getIsoDateInTimeZone(new Date(value), timeZone).slice(0, 4);
  const thisYear = getIsoDateInTimeZone(now, timeZone).slice(0, 4);
  return `${date}${year === thisYear ? "" : `, ${year}`} at ${time}`;
}

/** "7:00 AM - 3:00 PM", the hours of one party's shift; null with no set hours. */
export function requestShiftHours(
  request: ShiftRequest,
  party: "requester" | "target",
): string | null {
  const requester = party === "requester";
  const segment =
    (requester ? request.requesterPresentation : request.targetPresentation)?.segments?.[0] ??
    (requester ? request.requesterSegments : request.targetSegments)?.[0];
  const start =
    (requester ? request.requesterCustomStartTime : request.targetCustomStartTime) ??
    segment?.startTime;
  const end =
    (requester ? request.requesterCustomEndTime : request.targetCustomEndTime) ?? segment?.endTime;
  return start && end ? `${fmt12h(start)} - ${fmt12h(end)}` : null;
}

export interface SwapSide {
  shift: string;
  time?: string | null;
  date: string;
}

/** "Night Shift, 11:00 PM - 7:00 AM on Sat, Dec 5". */
export function describeSwapSide({ shift, time, date }: SwapSide, todayIso: string): string {
  return `${[shift || "shift", time].filter(Boolean).join(", ")} on ${formatScheduleDateLabel(date, todayIso)}`;
}

/**
 * Both shifts of a swap, each with its own date, asker's first: "Night Shift,
 * 11:00 PM - 7:00 AM on Sat, Dec 5 for your Day Shift on Thu, Dec 3".
 */
export function describeSwapShifts(
  asker: SwapSide,
  asked: SwapSide,
  todayIso: string,
  reader: "asker" | "asked" | null = null,
): string {
  const side = (swapSide: SwapSide) => describeSwapSide(swapSide, todayIso);
  return `${reader === "asker" ? "Your " : ""}${side(asker)} for ${
    reader === "asked" ? "your " : ""
  }${side(asked)}`;
}
