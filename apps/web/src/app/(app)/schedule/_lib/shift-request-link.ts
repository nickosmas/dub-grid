/** `request=drop|swap` opens the viewer's own cell on `date` in that request panel (61b2). */
export type ShiftRequestParam = "drop" | "swap";

export function parseShiftRequestParam(value: string | null): ShiftRequestParam | null {
  return value === "drop" || value === "swap" ? value : null;
}

/** The Schedule page link the Home's Drop shift and Swap open. */
export function shiftRequestHref(dateKey: string, mode: ShiftRequestParam): string {
  return `/schedule?${new URLSearchParams({ date: dateKey, request: mode })}`;
}
