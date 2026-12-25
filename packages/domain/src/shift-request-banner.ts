import type { ShiftRequestStatus } from "./requests";
import {
  isOpenShiftVolunteer,
  isOwnShiftRequest,
  type ShiftRequestCopyInput,
} from "./shift-request-copy";
import { readShiftRequestNote } from "./shift-request-note";

/**
 * A banner's color. A decided request is tinted by what it did to the shift
 * (as the grid's request results are) or gray when nothing changed; a
 * waiting one is slate while a teammate must answer, amber while a manager
 * must.
 */
export type ShiftRequestBannerTone =
  "gained" | "changed" | "handed_on" | "lost" | "none" | "teammate" | "manager";

/** The request's own symbol, as `REQUEST_GLYPH_PATHS` draws it. */
export type ShiftRequestBannerGlyph = "arrow_in" | "arrows" | "arrow_out" | "arrow_down";

export interface ShiftRequestBanner {
  tone: ShiftRequestBannerTone;
  glyph: ShiftRequestBannerGlyph;
  title: string;
  line: string;
}

export type ShiftRequestBannerInput = ShiftRequestCopyInput & {
  status: ShiftRequestStatus;
  adminNote?: string | null;
  /** Who decided it; null when unknown or hidden from this reader. */
  adminName?: string | null;
};

export interface ShiftRequestBannerViewer {
  employeeId: string | null;
  /** The reader can approve shift requests, so their own answers settle a request. */
  canApprove: boolean;
  /** A Gridmaster impersonating a member: nothing is approved on the spot. */
  impersonating?: boolean;
  /** False where the organization lets pickups and swaps go on the schedule by themselves. */
  approvalRequired?: boolean;
}

function firstName(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? "";
  return trimmed.split(/\s+/)[0] || trimmed;
}

function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/** A pickup aimed at a teammate who covers the asker's shift while they take an absence. */
function isCoverRequest(request: ShiftRequestBannerInput): boolean {
  return (
    request.type === "pickup" &&
    request.targetEmpId != null &&
    request.absenceTypeId != null &&
    request.parentRequestId == null
  );
}

/** Which way the shift moves for this reader: a shift they offered goes out. */
function glyphOf(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBannerGlyph {
  if (request.type === "swap") return "arrows";
  if (request.type === "calloff") return "arrow_down";
  return isOwnShiftRequest(request, viewer.employeeId) && !isOpenShiftVolunteer(request)
    ? "arrow_out"
    : "arrow_in";
}

/**
 * The line an opened request leads with: what it did and who decided it, or,
 * while it waits, on whom and what this reader's answer does. Someone who can
 * approve requests is never told a manager decides after them.
 */
export function describeShiftRequestBanner(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBanner {
  if (request.status === "open") return describeOpen(request, viewer);
  if (request.status === "pending_approval") return describePendingApproval(request, viewer);
  if (request.status === "approved") return describeApproved(request, viewer);
  return describeNothingChanged(request, viewer);
}

function settlesOnTheSpot(viewer: ShiftRequestBannerViewer): boolean {
  return viewer.canApprove && !viewer.impersonating;
}

function describeOpen(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBanner {
  const glyph = glyphOf(request, viewer);
  const isRequester = isOwnShiftRequest(request, viewer.employeeId);
  const isTarget = viewer.employeeId != null && viewer.employeeId === request.targetEmpId;
  const settles = settlesOnTheSpot(viewer);
  const goesAhead = viewer.approvalRequired === false && !viewer.impersonating;
  const claimLine = goesAhead
    ? "A claim goes on the schedule right away, unless a manager needs to approve it."
    : "A manager approves the claim.";

  if (request.targetEmpId != null) {
    const target = firstName(request.targetName);
    if (isTarget) {
      return {
        tone: "teammate",
        glyph,
        title: "Waiting for your answer",
        line: settles
          ? `Accepting approves it, since you can approve requests.${request.type === "swap" ? " Both shifts change at once." : ""}`
          : goesAhead
            ? "If you accept, it goes on the schedule right away, unless a manager needs to approve it."
            : "If you accept, a manager decides next. Nothing changes until then.",
      };
    }
    return {
      tone: "teammate",
      glyph,
      title: `Waiting for ${target} to respond`,
      line: isRequester
        ? settles
          ? `If ${target} accepts, it's approved at once, since you can approve requests.`
          : goesAhead
            ? `If ${target} accepts, it goes on the schedule right away, unless a manager needs to approve it.`
            : `If ${target} accepts, a manager decides next.`
        : goesAhead
          ? `If ${target} accepts, it goes on the schedule right away, unless a manager needs to approve it.`
          : settles
            ? `You can decide once ${target} accepts.`
            : `A manager decides once ${target} accepts.`,
    };
  }

  // A claim on a called-off shift waits on a manager, whoever makes it.
  const claimSettles = settles && request.parentRequestId == null;
  if (isRequester) {
    return {
      tone: "teammate",
      glyph,
      title: "Waiting for someone to pick it up",
      line: `Anyone qualified and free that day can claim it. ${
        settles ? "A claim is approved at once, since you can approve requests." : claimLine
      }`,
    };
  }
  // Someone with no shifts of their own, or who called this one off, can't claim it.
  const canClaim = viewer.employeeId != null && viewer.employeeId !== request.requesterEmpId;
  if (!canClaim) {
    return {
      tone: "teammate",
      glyph,
      title: "Open for pickup",
      line: `Anyone qualified and free that day can claim it. ${claimLine}`,
    };
  }
  return {
    tone: "teammate",
    glyph,
    title: "Open for pickup",
    line: claimSettles
      ? "Claiming it puts it on your schedule at once, since you can approve requests."
      : goesAhead
        ? "Claiming it puts it on your schedule right away, unless a manager needs to approve it."
        : "Claiming it sends it for approval.",
  };
}

function describePendingApproval(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBanner {
  const glyph = glyphOf(request, viewer);
  const isRequester = isOwnShiftRequest(request, viewer.employeeId);
  const isTarget = viewer.employeeId != null && viewer.employeeId === request.targetEmpId;
  const target = firstName(request.targetName);

  if (viewer.canApprove && !isRequester) {
    const taker = isTarget ? "You" : target;
    let line: string;
    if (request.type === "swap") {
      line = `${taker} accepted. Approving publishes both shifts at once.`;
    } else if (request.type === "calloff") {
      line = "Approving publishes the call-off at once.";
    } else if (isOpenShiftVolunteer(request)) {
      line = `Approving puts it on ${possessive(firstName(request.requesterName))} schedule at once.`;
    } else if (isCoverRequest(request)) {
      line = `${taker} accepted. Approving publishes the change at once.`;
    } else {
      line = `${taker} claimed it. Approving publishes the change at once.`;
    }
    return { tone: "manager", glyph, title: "Waiting for you to decide", line };
  }

  let line = "Nothing changes until a manager approves.";
  if (isRequester && request.type === "calloff") {
    line = "You're on this shift until a manager approves.";
  } else if (isRequester && isOpenShiftVolunteer(request)) {
    line = "It's on your schedule once a manager approves.";
  } else if (isTarget && request.type === "pickup") {
    line = "It's on your schedule once a manager approves.";
  }
  return { tone: "manager", glyph, title: "Waiting for a manager", line };
}

function approvedLine(request: ShiftRequestBannerInput, viewer: ShiftRequestBannerViewer): string {
  const viewerName =
    viewer.employeeId === request.requesterEmpId
      ? request.requesterName
      : viewer.employeeId === request.targetEmpId
        ? request.targetName
        : null;
  const note = readShiftRequestNote(request.adminNote, viewerName);
  if (note?.kind === "system") return note.text;
  return request.adminName ? `Approved by ${request.adminName}.` : "A manager approved it.";
}

function describeApproved(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBanner {
  const isRequester = viewer.employeeId != null && viewer.employeeId === request.requesterEmpId;
  const isTarget = viewer.employeeId != null && viewer.employeeId === request.targetEmpId;
  const requester = isRequester ? "You" : request.requesterName;
  const target = isTarget ? "You" : (request.targetName ?? "");
  const line = approvedLine(request, viewer);

  if (request.type === "swap") {
    const pair = isTarget
      ? `You and ${firstName(request.requesterName)}`
      : `${isRequester ? "You" : firstName(request.requesterName)} and ${firstName(request.targetName)}`;
    return { tone: "changed", glyph: "arrows", title: `${pair} swapped shifts`, line };
  }
  if (request.type === "calloff") {
    return {
      tone: "lost",
      glyph: "arrow_down",
      title: isRequester
        ? "Your shift was called off"
        : `${possessive(firstName(request.requesterName))} shift was called off`,
      line,
    };
  }
  if (request.parentRequestId != null || isOpenShiftVolunteer(request)) {
    const taker = request.parentRequestId != null ? target : requester;
    return {
      tone: "gained",
      glyph: "arrow_in",
      title: `${taker} picked up the open shift`,
      line,
    };
  }
  const whose = isRequester ? "your" : possessive(firstName(request.requesterName));
  if (isRequester) {
    return {
      tone: "handed_on",
      glyph: "arrow_out",
      title: isCoverRequest(request)
        ? `${request.targetName ?? ""} covers your shift`
        : `Given to ${request.targetName ?? ""}`,
      line,
    };
  }
  return {
    tone: "gained",
    glyph: "arrow_in",
    title: isCoverRequest(request)
      ? `${target} ${isTarget ? "cover" : "covers"} ${whose} shift`
      : `${target} picked up ${whose} shift`,
    line,
  };
}

function keptLine(request: ShiftRequestBannerInput, viewer: ShiftRequestBannerViewer): string {
  if (request.type === "swap") return "Both kept their shifts.";
  // An open shift has no one to keep it: it simply stays open.
  if (request.parentRequestId != null || isOpenShiftVolunteer(request)) {
    return "The shift stays open.";
  }
  return viewer.employeeId != null && viewer.employeeId === request.requesterEmpId
    ? "You kept the shift."
    : `${firstName(request.requesterName)} kept the shift.`;
}

function describeNothingChanged(
  request: ShiftRequestBannerInput,
  viewer: ShiftRequestBannerViewer,
): ShiftRequestBanner {
  const base = { tone: "none" as const, glyph: glyphOf(request, viewer), title: "Nothing changed" };
  const kept = keptLine(request, viewer);
  const note = readShiftRequestNote(request.adminNote);

  if (request.status === "rejected") {
    const by = request.adminName ? `Declined by ${request.adminName}.` : "A manager declined it.";
    return { ...base, line: `${by} ${kept}` };
  }
  if (request.status === "cancelled") {
    // The database records why it canceled one by itself, but not who
    // canceled the rest, so those name no one.
    if (note?.kind === "system") return { ...base, line: note.text };
    return { ...base, line: `Canceled before it was decided. ${kept}` };
  }
  const unclaimedOffer =
    request.type === "pickup" && request.targetEmpId == null && request.parentRequestId == null;
  return {
    ...base,
    line: unclaimedOffer
      ? `Nobody picked it up before it expired. ${kept}`
      : `It expired before it was decided. ${kept}`,
  };
}

/** The symbol a request wears on its asker's face, waiting or decided, and its color. */
export interface ShiftRequestMark {
  glyph: ShiftRequestBannerGlyph;
  /** What it did to the asker's shift; "none" while it waits or when nothing changed. */
  tone: Extract<ShiftRequestBannerTone, "gained" | "changed" | "handed_on" | "lost" | "none">;
}

/**
 * Seen from the asker, whose face it sits on: an open shift comes in, a
 * teammate's cover or an offer to anyone goes out, a swap trades, a call-off
 * drops it. Colored only once it was approved: gray while it waits, since
 * nothing has happened to the shift yet, and gray when nothing changed.
 */
export function describeShiftRequestMark(
  request: Pick<ShiftRequestBannerInput, "type" | "status" | "targetEmpId" | "parentRequestId">,
): ShiftRequestMark {
  const approved = request.status === "approved";
  if (request.type === "swap") return { glyph: "arrows", tone: approved ? "changed" : "none" };
  if (request.type === "calloff") return { glyph: "arrow_down", tone: approved ? "lost" : "none" };
  if (request.parentRequestId != null || isOpenShiftVolunteer(request))
    return { glyph: "arrow_in", tone: approved ? "gained" : "none" };
  return { glyph: "arrow_out", tone: approved ? "handed_on" : "none" };
}
