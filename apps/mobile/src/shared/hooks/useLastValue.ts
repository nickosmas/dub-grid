import { useState } from "react";

/**
 * The value, or the last one there was once it goes null. A sheet that shows
 * a picked thing closes over a few frames after the pick is cleared; without
 * this its words empty, or fall back, while it slides away.
 */
export function useLastValue<T>(value: T | null | undefined): T | null {
  const [last, setLast] = useState<T | null>(value ?? null);
  if (value != null && !Object.is(value, last)) setLast(() => value);
  return value ?? last;
}
