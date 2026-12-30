import { possessive, type ShiftRequestCopyInput } from "./shift-request-copy";
import { readShiftRequestNote } from "./shift-request-note";

export type ShiftRequestEventKind =
  | "asked"
  | "accepted"
  | "declined"
  | "claim_declined"
  | "approved"
  | "rejected"
  | "canceled"
  | "expired";

/** One recorded step (migration 175): what happened, who did it by their part, and when. */
export interface ShiftRequestEventInput {
  kind: ShiftRequestEventKind;
  at: string;
  by: "requester" | "target" | "manager" | null;
  /** A manager's name where the reader may see it, "you" for the reader. */
  name: string | null;
  /**
   * The teammate the request named at that step (migration 177). A shift whose
   * claim was declined can be claimed again, so its request names someone else.
   */
  teammate?: { empId: string; name: string | null } | null;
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
  const teammate = event.teammate ?? { empId: people.targetEmpId, name: people.targetName };
  const target =
    viewerEmployeeId && viewerEmployeeId === teammate.empId
      ? "You"
      : (teammate.name ?? "Your teammate");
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
    case "claim_declined":
      return by(`${target === "You" ? "Your" : possessive(target)} claim declined`);
    case "approved":
      // Nobody approved it when the organization doesn't require approval.
      return event.by === "requester" || event.by === null
        ? "Automatically approved"
        : by("Approved");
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

/** Someone who may approve their own request is approved as they ask: one step, not two. */
function approvedByAsker(event: ShiftRequestEventInput | undefined): boolean {
  return event?.kind === "approved" && event.by === "requester";
}

/** No manager answers this fast: an approval this close to the ask came with it. */
const AUTO_APPROVAL_WINDOW_MS = 10_000;

/** The note the database leaves when it approves a request as it is asked (migration 144). */
const AUTO_APPROVAL_NOTE = /^Auto-approved: /;

export function isAutoApprovalNote(note: string | null | undefined): boolean {
  return AUTO_APPROVAL_NOTE.test(note?.trim() ?? "");
}

function approvedAsAsked(request: {
  createdAt: string;
  resolvedAt: string | null;
  adminNote?: string | null;
}): boolean {
  if (isAutoApprovalNote(request.adminNote)) return true;
  return (
    request.resolvedAt != null &&
    Date.parse(request.resolvedAt) - Date.parse(request.createdAt) < AUTO_APPROVAL_WINDOW_MS
  );
}

/**
 * An expired request lapsed at its deadline. A server older than migration
 * 174 has no answered time for it, and its updated time is when it was asked.
 */
function lapsedAt(request: {
  resolvedAt: string | null;
  expiresAt?: string | null;
  updatedAt: string;
}): string {
  const times = [request.resolvedAt, request.expiresAt].filter(
    (time): time is string => time != null,
  );
  if (times.length === 0) return request.updatedAt;
  return times.reduce((earliest, time) =>
    Date.parse(time) < Date.parse(earliest) ? time : earliest,
  );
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
  const sorted = [...events].sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
  return sorted
    .filter((event, index) => !(event.kind === "asked" && approvedByAsker(sorted[index + 1])))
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
  expiresAt?: string | null;
  adminUserId: string | null;
  adminName?: string | null;
  adminNote?: string | null;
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
      return approvedAsAsked(request)
        ? [asked, { kind: "approved", at, by: "requester", name: null }]
        : [asked, { kind: "approved", at, ...manager }];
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
      return [asked, { kind: "expired", at: lapsedAt(request), by: null, name: null }];
    default:
      return [asked];
  }
}

/** A finished request as its opened row tells it on the web, under the row that dates its outcome. */
export interface FinishedShiftRequestStory {
  /** Two or more steps, or none: a lone step would repeat the row. */
  steps: ShiftRequestStep[];
  /** Why the request settled with nobody deciding it, or what its lone step was. */
  reason: string | null;
}

/**
 * The steps of a finished request, plus the reason the database recorded when
 * it settled one by itself ("Approved automatically because you can approve
 * requests."). The row above already says what happened and when, so a story
 * of one step is that reason alone, with no time (owner, 2026-12-22).
 */
export function describeFinishedShiftRequest(
  request: People & { adminNote?: string | null },
  events: readonly ShiftRequestEventInput[],
  viewerEmployeeId: string | null,
  timeZone: string | null | undefined,
): FinishedShiftRequestStory {
  const viewerName =
    viewerEmployeeId == null
      ? null
      : viewerEmployeeId === request.requesterEmpId
        ? request.requesterName
        : viewerEmployeeId === request.targetEmpId
          ? request.targetName
          : null;
  const note = readShiftRequestNote(request.adminNote, viewerName);
  const reason = note?.kind === "system" ? note.text : null;
  const steps = describeShiftRequestHistory(request, events, viewerEmployeeId, timeZone);
  if (steps.length > 1) return { steps, reason };
  const lone = steps[0];
  return { steps: [], reason: reason ?? (lone ? `${lone.title}.` : null) };
}
