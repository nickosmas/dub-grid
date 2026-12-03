/** `request=drop|swap` opens the viewer's own cell on `date` in that request panel (61b2). */
export type ShiftRequestParam = "drop" | "swap";

export function parseShiftRequestParam(value: string | null): ShiftRequestParam | null {
  return value === "drop" || value === "swap" ? value : null;
}

/** A Schedule page link that opens a day with a drop or swap request ready to fill in. */
export function shiftRequestHref(dateKey: string, mode: ShiftRequestParam): string {
  return `/schedule?${new URLSearchParams({ date: dateKey, request: mode })}`;
}
