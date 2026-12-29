export type DataRequestKind = "copy" | "erase";
export type DataRequestStatus = "open" | "done" | "refused";

/** Someone's request for a copy of their data, or for its deletion. */
export interface DataRequest {
  id: string;
  kind: DataRequestKind;
  userId: string;
  /** The email is null once their data is deleted. The name stays. */
  name: string | null;
  email: string | null;
  requestedOn: string;
  dueOn: string;
  openedBy: string;
  copiedAt: string | null;
  status: DataRequestStatus;
  closedAt: string | null;
  closedBy: string | null;
  note: string | null;
}

export const DATA_REQUEST_KINDS: Record<DataRequestKind, string> = {
  copy: "A copy of their data",
  erase: "Delete their data",
};

/** Days from today until a request is due, negative once it is late. */
export function daysUntilDue(dueOn: string, today: string): number {
  return Math.round((Date.parse(dueOn) - Date.parse(today)) / 86_400_000);
}

export function describeDue(dueOn: string, today: string): string {
  const days = daysUntilDue(dueOn, today);
  if (days === 0) return "Due today";
  const count = `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
  return days < 0 ? `${count} late` : `Due in ${count}`;
}
