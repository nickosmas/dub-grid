"use client";

import React, { useId, useRef, useState } from "react";

import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Button } from "@/components/Button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { HintContent } from "./hint.types";
import { hint } from "./hint.types";

export interface HintProps {
  /** Tooltip text, or several short lines. Each is branded to max 80 characters by convention. */
  content: HintContent | readonly HintContent[];
  /** Preferred placement side. Auto-flips near viewport edges. */
  side?: "top" | "bottom" | "left" | "right";
  /** Suppress the tooltip (e.g. while editing). */
  disabled?: boolean;
  /** The trigger element. */
  children: React.ReactElement;
}

interface DisableableButtonProps {
  disabled?: boolean;
  "aria-disabled"?: boolean | "true" | "false";
  "aria-describedby"?: string;
  children?: React.ReactNode;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

function swallowActivation(event: React.MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * A natively disabled button takes neither the pointer nor keyboard focus, so
 * a hint on it could never open, and that hint is usually the one saying why
 * it is disabled. Such a button becomes `aria-disabled` instead: it stays
 * focusable and hoverable, is still announced as disabled, and a click, Enter
 * or Space (or a form's implicit submit) does nothing. Returns null for any
 * other trigger, which is left as it is.
 */
export function reachableDisabledTrigger(
  child: React.ReactElement,
  descriptionId: string,
  description: React.ReactNode,
): React.ReactElement | null {
  if (child.type !== Button && child.type !== "button") return null;
  const props = child.props as DisableableButtonProps;
  if (!props.disabled) return null;
  return React.cloneElement(
    child as React.ReactElement<DisableableButtonProps>,
    {
      disabled: false,
      "aria-disabled": true,
      // Base UI's tooltip is visual only, so the reason is also given to
      // screen readers as the button's description. A hidden node is left out
      // of the button's name but can still describe it.
      "aria-describedby": [props["aria-describedby"], descriptionId].filter(Boolean).join(" "),
      onClick: swallowActivation,
    },
    <React.Fragment key="content">{props.children}</React.Fragment>,
    <span key={descriptionId} id={descriptionId} hidden>
      {description}
    </span>,
  );
}

function HintText({ content }: { content: HintProps["content"] }) {
  if (typeof content === "string") return content;
  return (
    <span className="flex flex-col items-start gap-0.5">
      {content.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}

/**
 * Lightweight, ambient tooltip. Appears on hover (500ms delay) or keyboard
 * focus (instant). Dismisses on mouse-leave or Escape. Persists while cursor
 * is over the tooltip itself. A disabled button keeps its hint reachable:
 * see `reachableDisabledTrigger`.
 */
export function Hint({ content, side = "top", disabled = false, children }: HintProps) {
  const descriptionId = useId();
  // The tooltip stays mounted while suppressed so the trigger keeps its place
  // in the tree: unwrapping it would remount the button and drop its focus.
  const disabledTrigger = disabled
    ? null
    : reachableDisabledTrigger(children, descriptionId, <HintText content={content} />);

  return (
    <Tooltip disabled={disabled}>
      <TooltipTrigger render={disabledTrigger ?? children} />
      <TooltipContent side={side}>
        <HintText content={content} />
      </TooltipContent>
    </Tooltip>
  );
}

interface MaybeHintProps {
  content?: string | null;
  side?: "top" | "bottom" | "left" | "right";
  disabled?: boolean;
  children: React.ReactElement;
}

export function MaybeHint({ content, side = "top", disabled = false, children }: MaybeHintProps) {
  return (
    <Hint content={hint(content ?? "")} side={side} disabled={disabled || !content}>
      {children}
    </Hint>
  );
}

/* ── HelpHint ─────────────────────────────────────────────── */

interface HelpHintProps {
  /** Help text. Branded to max 80 characters by convention. */
  content: HintContent;
  side?: "top" | "bottom" | "left" | "right";
  /** Icon size in px (default 14). */
  size?: number;
}

/**
 * A small "?" icon that shows contextual help on click.
 */
export function HelpHint({ content, side = "top", size = 14 }: HelpHintProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupId = useId();

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        aria-label="Help"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        className="help-hint-trigger"
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((previous) => !previous);
        }}
        style={{
          width: size + 6,
          height: size + 6,
          fontSize: size - 2,
        }}
      >
        ?
      </Button>

      {open && triggerRef.current ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverContent
            id={popupId}
            role="dialog"
            aria-label="Help"
            anchor={triggerRef}
            side={side}
            align="center"
            card
            positionMethod="fixed"
            collisionPadding={12}
            collisionAvoidance={{
              side: "flip",
              align: "shift",
              fallbackAxisSide: "none",
            }}
            style={{
              maxWidth: 260,
              padding: "10px 12px",
              borderRadius: "var(--dg-radius-md)",
              color: "var(--dg-color-text-primary)",
              fontSize: "var(--dg-fs-caption)",
              lineHeight: 1.45,
            }}
          >
            {content}
          </PopoverContent>
        </Popover>
      ) : null}
    </>
  );
}
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";
