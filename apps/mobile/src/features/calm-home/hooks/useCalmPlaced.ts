import { useEffect, useState } from "react";
import { useCalmMarks } from "../lib/foot";

/** The page measures itself over a few frames; once its marks hold this long, they are done. */
const SETTLED_MS = 60;

/**
 * Whether the calm page's picture has taken its place. It centers itself from
 * what the page measures once it is laid out, so the launch splash stays until
 * then and nobody sees it move into place. True for a Home that isn't calm.
 */
export function useCalmPlaced(isCalm: boolean): boolean {
  const marks = useCalmMarks();
  const foot = marks.foot.use();
  const open = marks.open.use();
  const [isPlaced, setIsPlaced] = useState(false);
  useEffect(() => {
    if (isPlaced || !isCalm || foot == null || open == null) return;
    const timer = setTimeout(() => setIsPlaced(true), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [foot, isCalm, isPlaced, open]);
  return isPlaced || !isCalm;
}
