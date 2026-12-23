"use client";

import React, { useRef, useState } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** True when the element's text is cut off by an ellipsis or a line clamp. */
export function isTruncated(element: Element | null): boolean {
  if (!element) return false;
  return (
    element.scrollWidth > element.clientWidth + 0.5 ||
    element.scrollHeight > element.clientHeight + 1
  );
}

interface OverflowHintProps {
  /** The full text. Omit or leave empty for no hint. */
  content?: string | null;
  side?: "top" | "bottom" | "left" | "right";
  /** The element whose text can truncate; it is measured when the hint would open. */
  children: React.ReactElement;
}

/** Shows the full text as a hint, only while the child's text is cut off. */
export function OverflowHint({ content, side = "top", children }: OverflowHintProps) {
  // Typed as the trigger's default element; any element measures the same.
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);

  if (!content) return children;

  return (
    <Tooltip open={open} onOpenChange={(next) => setOpen(next && isTruncated(triggerRef.current))}>
      <TooltipTrigger ref={triggerRef} render={children} />
      <TooltipContent side={side}>{content}</TooltipContent>
    </Tooltip>
  );
}
