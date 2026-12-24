/** `request=drop|swap` opens the viewer's own cell on `date` in that request panel (61b2). */
export type ShiftRequestParam = "drop" | "swap";

export function parseShiftRequestParam(value: string | null): ShiftRequestParam | null {
  return value === "drop" || value === "swap" ? value : null;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** `requestId`, the request an alert's link names; anything but an id is ignored. */
export function parseRequestIdParam(value: string | null): string | null {
  return value && UUID.test(value) ? value : null;
}

/** A Schedule page link that opens a day with a drop or swap request ready to fill in. */
export function shiftRequestHref(dateKey: string, mode: ShiftRequestParam): string {
  return `/schedule?${new URLSearchParams({ date: dateKey, request: mode })}`;
}
