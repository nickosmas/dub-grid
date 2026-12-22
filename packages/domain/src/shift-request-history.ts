import type { ShiftRequestCopyInput } from "./shift-request-copy";

export type ShiftRequestEventKind =
  "asked" | "accepted" | "declined" | "approved" | "rejected" | "canceled" | "expired";

/** One recorded step (migration 175): what happened, who did it by their part, and when. */
export interface ShiftRequestEventInput {
  kind: ShiftRequestEventKind;
  at: string;
  by: "requester" | "target" | "manager" | null;
  /** A manager's name where the reader may see it, "you" for the reader. */
  name: string | null;
}

export interface ShiftRequestStep {
  title: string;
  /** "Mon, Dec 14, 9:12 AM", where the organization is. */
  when: string;
  /** The step that gave the shift away or took it: an approval. */
  changedShifts: boolean;
}

type People = Pick<
  ShiftRequestCopyInput,
  "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName"
>;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(
  timeZone: string | null | undefined,
  part: "day" | "time",
): Intl.DateTimeFormat {
  const key = `${part}:${timeZone || ""}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      ...(part === "day"
        ? { weekday: "short", month: "short", day: "numeric" }
        : { hour: "numeric", minute: "2-digit", hour12: true }),
      ...(timeZone ? { timeZone } : {}),
    } as Intl.DateTimeFormatOptions);
    formatters.set(key, formatter);
  }
  return formatter;
}

/**
 * "Mon, Dec 14, 9:12 AM". Formatted as two parts, since engines join a date
 * and time differently (Hermes says "at") and Hermes has no time parts.
 */
function stepTime(timeZone: string | null | undefined, at: string): string {
  const date = new Date(at);
  return `${formatterFor(timeZone, "day").format(date)}, ${formatterFor(timeZone, "time").format(date)}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stepTitle(
  event: ShiftRequestEventInput,
  people: People,
  viewerEmployeeId: string | null,
): string {
  const requester =
    viewerEmployeeId && viewerEmployeeId === people.requesterEmpId ? "You" : people.requesterName;
  const target =
    viewerEmployeeId && viewerEmployeeId === people.targetEmpId
      ? "You"
      : (people.targetName ?? "Your teammate");
  const by = (verb: string) => (event.name ? `${verb} by ${event.name}` : verb);
  switch (event.kind) {
    case "asked":
      if (event.by === "manager") {
        return event.name ? `${capitalize(event.name)} opened it` : "A manager opened it";
      }
      return `${requester} asked`;
    case "accepted":
      return `${target} accepted`;
    case "declined":
      return `${target} declined`;
    case "approved":
      return by("Approved");
    case "rejected":
      return by("Declined");
    case "canceled":
      if (event.by === "requester") return `${requester} canceled`;
      if (event.by === "target") return `${target} canceled`;
      return event.by === "manager" ? by("Canceled") : "Canceled";
    case "expired":
      return "Expired";
  }
}

/**
 * A request's steps as a past request's card tells them, oldest first: who
 * asked, a teammate's answer, a manager's decision, or how it ended.
 */
export function describeShiftRequestHistory(
  people: People,
  events: readonly ShiftRequestEventInput[],
  viewerEmployeeId: string | null,
  timeZone: string | null | undefined,
): ShiftRequestStep[] {
  return [...events]
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at))
    .map((event) => ({
      title: stepTitle(event, people, viewerEmployeeId),
      when: stepTime(timeZone, event.at),
      changedShifts: event.kind === "approved",
    }));
}

/**
 * What a request's own fields tell of it, for a server that sends no steps:
 * when it was asked and how it ended. A teammate's yes isn't known from them.
 */
export function shiftRequestEventsFromRequest(request: {
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  updatedAt: string;
  adminUserId: string | null;
  adminName?: string | null;
  targetEmpId: string | null;
}): ShiftRequestEventInput[] {
  const asked: ShiftRequestEventInput = {
    kind: "asked",
    at: request.createdAt,
    by: "requester",
    name: null,
  };
  const at = request.resolvedAt ?? request.updatedAt;
  const manager = { by: "manager" as const, name: request.adminName ?? null };
  switch (request.status) {
    case "approved":
      return [asked, { kind: "approved", at, ...manager }];
    case "rejected":
      return [
        asked,
        request.adminUserId == null && request.targetEmpId != null
          ? { kind: "declined", at, by: "target", name: null }
          : { kind: "rejected", at, ...manager },
      ];
    case "cancelled":
      return [asked, { kind: "canceled", at, by: null, name: null }];
    case "expired":
      return [asked, { kind: "expired", at, by: null, name: null }];
    default:
      return [asked];
  }
}
