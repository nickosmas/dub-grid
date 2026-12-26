"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { isTopProgressActive, settleNavigation, subscribeTopProgress } from "@/lib/top-progress";

/** A load this short shows no bar: the flash reads as a glitch. */
export const PROGRESS_DELAY_MS = 150;
/** One load often hands over to the next; a gap this short keeps the bar going. */
export const PROGRESS_HANDOVER_MS = 120;
const PROGRESS_FINISH_MS = 350;

type Phase = "idle" | "running" | "finishing";

/** The thin bar at the top of the window while anything is loading. */
export default function TopProgressBar() {
  const active = useSyncExternalStore(subscribeTopProgress, isTopProgressActive, () => false);
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  useEffect(() => settleNavigation(), [pathname]);

  useEffect(() => {
    const running = phaseRef.current === "running";
    if (active === running) return;
    if (!active && phaseRef.current !== "running") return;
    const timer = setTimeout(
      () => setPhase(active ? "running" : "finishing"),
      active ? PROGRESS_DELAY_MS : PROGRESS_HANDOVER_MS,
    );
    return () => clearTimeout(timer);
  }, [active, phase]);

  useEffect(() => {
    if (phase !== "finishing") return;
    const timer = setTimeout(() => setPhase("idle"), PROGRESS_FINISH_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "idle") return null;
  return (
    <div data-progress-bar="" data-phase={phase} className="dg-top-progress">
      <div className="dg-top-progress-fill" />
    </div>
  );
}
