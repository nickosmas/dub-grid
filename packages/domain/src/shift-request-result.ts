/** How a shift came to its person through an approved request. */
export interface ShiftRequestResultInput {
  requestType: "pickup" | "swap";
  fromOpenShift: boolean;
  otherEmployeeName: string | null;
  approvedAt: string;
  approvedByName: string | null;
  approval?: ShiftRequestApproval | null;
}

/** An approval told apart from a named manager's. */
export type ShiftRequestApproval = "automatic" | "you";

/** What a request did to a shift; each kind has its own icon and color. */
export type ShiftRequestResultKind = "open_shift" | "taken" | "swapped" | "given" | "called_off";

export interface ShiftRequestResultLines {
  kind: ShiftRequestResultKind;
  title: string;
  approvedLine: string;
}

/**
 * Whether a result gained its person a shift, changed it, handed it on at
 * their own ask, or lost it to a call-off.
 */
export function shiftRequestResultTone(
  kind: ShiftRequestResultKind,
): "gained" | "changed" | "handed_on" | "lost" {
  if (kind === "swapped") return "changed";
  if (kind === "given") return "handed_on";
  return kind === "called_off" ? "lost" : "gained";
}

function requestResultKind(result: ShiftRequestResultInput): ShiftRequestResultKind {
  if (result.requestType === "swap") return "swapped";
  return result.fromOpenShift ? "open_shift" : "taken";
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function approvedAtFormatter(timeZone: string | null | undefined): Intl.DateTimeFormat {
  const key = timeZone || "";
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      ...(timeZone ? { timeZone } : {}),
    });
    formatters.set(key, formatter);
  }
  return formatter;
}

function requestResultTitle(result: ShiftRequestResultInput): string {
  const other = result.otherEmployeeName?.trim() || null;
  if (result.requestType === "swap") return other ? `Swapped with ${other}` : "Swapped";
  if (result.fromOpenShift) return "Picked up as an open shift";
  return other ? `Picked up from ${other}` : "Picked up";
}

function approvedLineFor(
  approved: {
    approvedAt: string;
    approvedByName: string | null;
    approval?: ShiftRequestApproval | null;
  },
  timeZone?: string | null,
): string {
  const at = new Date(approved.approvedAt);
  const when = Number.isNaN(at.getTime()) ? null : approvedAtFormatter(timeZone).format(at);
  const lead =
    approved.approval === "automatic"
      ? "Approved automatically"
      : approved.approval === "you"
        ? "Approved by you"
        : approved.approvedByName?.trim()
          ? `Approved by ${approved.approvedByName.trim()}`
          : "Approved";
  if (!when) return lead;
  return lead === "Approved" ? `Approved ${when}` : `${lead}, ${when}`;
}

/** The two quiet lines a shift carries for the request that gave it to its person. */
export function describeShiftRequestResult(
  result: ShiftRequestResultInput,
  timeZone?: string | null,
): ShiftRequestResultLines {
  return {
    kind: requestResultKind(result),
    title: requestResultTitle(result),
    approvedLine: approvedLineFor(result, timeZone),
  };
}

/** A shift that left its person: given away in a pickup, or called off. */
export interface DepartedShiftInput {
  role: "given" | "called_off";
  otherEmployeeName: string | null;
  approvedAt: string;
  approvedByName: string | null;
  approval?: ShiftRequestApproval | null;
}

/** The two quiet lines a given-away or called-off shift carries. */
export function describeDepartedShift(
  departed: DepartedShiftInput,
  timeZone?: string | null,
): ShiftRequestResultLines {
  const taker = departed.otherEmployeeName?.trim() || null;
  const title =
    departed.role === "called_off" ? "Called off" : taker ? `Picked up by ${taker}` : "Given away";
  return {
    kind: departed.role,
    title,
    approvedLine: approvedLineFor(departed, timeZone),
  };
}
