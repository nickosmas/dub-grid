"use client";

import React, { useRef, useState } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** True when the element's text is cut off, by an ellipsis or a line clamp. */
export function isTruncated(el: Element | null): boolean {
  if (!el) return false;
  return el.scrollWidth > el.clientWidth + 0.5 || el.scrollHeight > el.clientHeight + 0.5;
}

interface TruncationHintProps {
  /** The full value; shown only while the trigger's text is cut off. */
  content: string | null | undefined;
  side?: "top" | "bottom" | "left" | "right";
  /** The element that truncates (it carries the ellipsis or clamp). */
  children: React.ReactElement;
}

/**
 * A hint holding the full value of text that can truncate. It opens only when
 * the text is actually cut off at the moment it is hovered or focused, so a
 * value that fits never repeats itself in a tooltip.
 */
export function TruncationHint({ content, side = "top", children }: TruncationHintProps) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  if (!content) return children;
  return (
    <Tooltip open={open} onOpenChange={(next) => setOpen(next && isTruncated(triggerRef.current))}>
      {/* The trigger renders the child, whatever element it is. */}
      <TooltipTrigger ref={triggerRef as React.Ref<HTMLButtonElement>} render={children} />
      <TooltipContent side={side}>{content}</TooltipContent>
    </Tooltip>
  );
}
