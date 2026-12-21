import { useEffect, useRef } from "react";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";

/**
 * Leaves a page opened from Home's week once the organization's day turns
 * over, whether it was open across midnight or comes back from the
 * background on a later day, so Home is what greets a new day rather than
 * yesterday's page (owner, 2026-12-15). One clock: the organization's time
 * zone, read only once it is known, so its arrival is never taken for a new
 * day.
 */
export function useLeaveOnNewDay(timeZone: string | null | undefined, leave: () => void): void {
  const now = useRealtimeNow();
  const today = timeZone ? getIsoDateInTimeZone(now, timeZone) : null;
  const openedOn = useRef<string | null>(null);
  const left = useRef(false);
  useEffect(() => {
    if (today == null || left.current) return;
    if (openedOn.current == null) {
      openedOn.current = today;
      return;
    }
    if (today !== openedOn.current) {
      left.current = true;
      leave();
    }
  }, [leave, today]);
}
