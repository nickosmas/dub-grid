"use client";

import React, { useId } from "react";

import {
  reachableDisabledTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/hint";

export const BUSY_HINT = "Wait for the change in progress to finish";

/**
 * Says why a button is disabled while a change saves. The tooltip stays
 * mounted either way, so the button keeps its focus as `busy` flips.
 */
export function BusyHint({ busy, children }: { busy: boolean; children: React.ReactElement }) {
  const descriptionId = useId();
  const trigger = busy ? reachableDisabledTrigger(children, descriptionId, BUSY_HINT) : null;
  return (
    <Tooltip disabled={!busy}>
      <TooltipTrigger render={trigger ?? children} />
      <TooltipContent side="top">{BUSY_HINT}</TooltipContent>
    </Tooltip>
  );
}
