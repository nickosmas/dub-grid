import { useEffect, useEffectEvent } from "react";
import { flushSync } from "react-dom";
import { isPrintViewLoaded, preloadPrintView } from "@/components/PrintScheduleViewLazy";

const PRELOAD_DELAY_MS = 2000;

/**
 * Makes the browser's own Print menu print the schedule's pages. A page can't
 * stop that menu, but what it draws on `beforeprint` is what prints.
 */
export function useBrowserPrint(enabled: boolean, drawPages: () => void): void {
  const draw = useEffectEvent(drawPages);
  useEffect(() => {
    if (!enabled) return;
    const preload = setTimeout(() => void preloadPrintView().catch(() => {}), PRELOAD_DELAY_MS);
    const handleBeforePrint = () => {
      if (isPrintViewLoaded()) flushSync(draw);
    };
    window.addEventListener("beforeprint", handleBeforePrint);
    return () => {
      clearTimeout(preload);
      window.removeEventListener("beforeprint", handleBeforePrint);
    };
  }, [enabled]);
}
