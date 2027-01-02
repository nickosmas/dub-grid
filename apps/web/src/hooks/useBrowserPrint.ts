import { useEffect, useEffectEvent } from "react";
import { flushSync } from "react-dom";

/**
 * Makes the browser's own Print menu print the schedule's pages. A page can't
 * stop that menu, but what it draws on `beforeprint` is what prints.
 */
export function useBrowserPrint(enabled: boolean, drawPages: () => void): void {
  const draw = useEffectEvent(drawPages);
  useEffect(() => {
    if (!enabled) return;
    const handleBeforePrint = () => flushSync(draw);
    window.addEventListener("beforeprint", handleBeforePrint);
    return () => window.removeEventListener("beforeprint", handleBeforePrint);
  }, [enabled]);
}
