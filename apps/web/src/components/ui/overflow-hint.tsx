"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Whether an ellipsized element is cut short. Measured again when its text
 * changes and when it resizes.
 */
export function useIsOverflowing<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflowing(el.scrollWidth > el.clientWidth + 0.5);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  return [ref, overflowing] as const;
}

/**
 * A hint that spells out a truncated label, and stays quiet while the label
 * fits. The tooltip is disabled rather than unmounted, so the trigger is not
 * remounted (and focus not lost) when its width changes.
 */
export function OverflowHint({
  content,
  overflowing,
  side = "top",
  children,
}: {
  content: string;
  overflowing: boolean;
  side?: "top" | "bottom" | "left" | "right";
  children: React.ReactElement;
}) {
  return (
    <Tooltip disabled={!overflowing}>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>{content}</TooltipContent>
    </Tooltip>
  );
}
