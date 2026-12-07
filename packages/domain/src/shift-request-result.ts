/** How a shift came to its person through an approved request. */
export interface ShiftRequestResultInput {
  requestType: "pickup" | "swap";
  fromOpenShift: boolean;
  otherEmployeeName: string | null;
  approvedAt: string;
  approvedByName: string | null;
}

export interface ShiftRequestResultLines {
  title: string;
  approvedLine: string;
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
  if (result.fromOpenShift) return "Picked up an open shift";
  return other ? `Picked up from ${other}` : "Picked up";
}

/** The two quiet lines a shift carries for the request that gave it to its person. */
export function describeShiftRequestResult(
  result: ShiftRequestResultInput,
  timeZone?: string | null,
): ShiftRequestResultLines {
  const at = new Date(result.approvedAt);
  const when = Number.isNaN(at.getTime()) ? null : approvedAtFormatter(timeZone).format(at);
  const approver = result.approvedByName?.trim() || null;
  const approvedLine = approver
    ? when
      ? `Approved by ${approver}, ${when}`
      : `Approved by ${approver}`
    : when
      ? `Approved ${when}`
      : "Approved";
  return { title: requestResultTitle(result), approvedLine };
}
