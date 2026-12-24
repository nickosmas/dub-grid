"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/Button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { MOBILE, useMediaQuery } from "@/hooks";
import { MarkPicture, StepPicture } from "./GuidePictures";
import {
  bringIntoView,
  CARD_HEIGHT,
  findTargets,
  isCutOff,
  measureTargets,
  sitsUnderCard,
  type CoachStep,
  type TargetRect,
} from "./coach-steps";

const RING_GAP = 6;
/** Long enough for a smooth scroll to end. */
const SCROLL_AGAIN_MS = 900;
/** After this, the page is the person’s to scroll. */
const SETTLING_MS = 4_000;

interface CoachViewProps {
  step: CoachStep;
  /** Where in the guide this is, such as "2 of 4". */
  count: string;
  /** The words that leave early; none on a last step, whose own button ends it. */
  endLabel?: string;
  onEnd: () => void;
  actions: ReactNode;
  /** Focused when the step opens. */
  actionRef: RefObject<HTMLButtonElement | null>;
  /** What the step points at can be used; the rest of the page never can. */
  isTargetLive?: boolean;
  /** Shows the step with nothing to point at yet; otherwise it waits. */
  isShownWithoutTarget?: boolean;
}

/** One step: the page dimmed around what it points at, and the card beside it. */
export function CoachView({
  step,
  count,
  endLabel,
  onEnd,
  actions,
  actionRef,
  isTargetLive = false,
  isShownWithoutTarget = true,
}: CoachViewProps) {
  const isPhone = useMediaQuery(MOBILE);
  const cardRef = useRef<HTMLDivElement>(null);
  const { rect, isUnderCard } = useTarget(step, isPhone, cardRef);
  const isShown = rect !== null || isShownWithoutTarget;

  const ring = useMemo(
    () =>
      rect && {
        left: rect.left - RING_GAP,
        top: rect.top - RING_GAP,
        width: rect.width + RING_GAP * 2,
        height: rect.height + RING_GAP * 2,
      },
    [rect],
  );
  // A popover without an anchor is never placed, and stays invisible.
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () =>
        ring
          ? new DOMRect(ring.left, ring.top, ring.width, ring.height)
          : new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0),
    }),
    [ring],
  );

  const sheet = isUnderCard ? "top" : "sheet";
  const placement = isPhone ? sheet : ring ? null : "centered";

  return (
    <>
      {createPortal(
        <div
          className="dg-coach-layer"
          data-coach-layer=""
          data-live={isTargetLive && ring ? "" : undefined}
        >
          {ring ? <div className="dg-coach-ring" style={ring} /> : null}
          {!ring && isShown ? <div className="dg-coach-dim" /> : null}
          {isTargetLive && ring ? (
            <>
              <div className="dg-coach-block" style={{ inset: 0, height: Math.max(0, ring.top) }} />
              <div className="dg-coach-block" style={{ inset: 0, top: ring.top + ring.height }} />
              <div
                className="dg-coach-block"
                style={{
                  top: ring.top,
                  left: 0,
                  width: Math.max(0, ring.left),
                  height: ring.height,
                }}
              />
              <div
                className="dg-coach-block"
                style={{
                  top: ring.top,
                  left: ring.left + ring.width,
                  right: 0,
                  height: ring.height,
                }}
              />
            </>
          ) : null}
        </div>,
        document.body,
      )}
      {isShown ? (
        <Popover
          open
          modal={isTargetLive ? false : "trap-focus"}
          onOpenChange={(open, details) => {
            if (!open && details.reason === "escape-key") onEnd();
          }}
        >
          <PopoverContent
            ref={cardRef}
            card={!placement}
            anchor={anchor}
            side={step.side}
            sideOffset={4}
            arrowPadding={16}
            collisionPadding={16}
            positionMethod="fixed"
            initialFocus={actionRef}
            aria-label={step.title}
            data-coach-card=""
            className={placement ? `dg-coach dg-coach--${placement}` : "dg-coach"}
            style={{ borderRadius: "var(--dg-radius-xl)" }}
            positionerClassName={placement ? `dg-coach-${placement}-position` : undefined}
          >
            {step.marks ? <MarkPicture {...step.marks} /> : null}
            {step.picture && !isPhone ? <StepPicture picture={step.picture} /> : null}
            <div className="dg-coach__top">
              <span className="dg-coach__count">{count}</span>
              {endLabel ? (
                <Button type="button" className="dg-coach__end" onClick={onEnd}>
                  {endLabel}
                </Button>
              ) : null}
            </div>
            <div aria-live="polite">
              <h2 className="dg-coach__title">{step.title}</h2>
              <p className="dg-coach__body">{step.body}</p>
            </div>
            <div className="dg-coach__actions">{actions}</div>
          </PopoverContent>
        </Popover>
      ) : null}
    </>
  );
}

/**
 * Where the step's target is, brought into view and followed as the page
 * moves. On a phone the card covers the foot of the page, so it ends above it.
 */
function useTarget(
  step: CoachStep | null,
  isPhone: boolean,
  cardRef: RefObject<HTMLDivElement | null>,
): { rect: TargetRect | null; isUnderCard: boolean } {
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [isUnderCard, setIsUnderCard] = useState(false);

  useEffect(() => {
    if (!step) return;
    // Room is kept for a phone's card while it isn't drawn. Otherwise what it
    // covers would hide it, then show again and bring it back, over and over.
    let cardTop = window.innerHeight - CARD_HEIGHT;
    let broughtAt = -Infinity;
    const openedAt = performance.now();
    const follow = () => {
      // Found again each time: the page can redraw this part of itself.
      const targets = findTargets(step);
      const isUnder = isPhone && sitsUnderCard(targets);
      cardTop = cardRef.current?.getBoundingClientRect().top || cardTop;
      const floor = isPhone && !isUnder ? cardTop : window.innerHeight;
      const next = measureTargets(targets, floor);
      const now = performance.now();
      // A long schedule draws its last rows late and pushes the others down, so
      // one scroll as the step opens can come too early.
      const isDue = now - broughtAt > SCROLL_AGAIN_MS;
      const isFirst = broughtAt === -Infinity;
      const isMissing = next === null || (now - openedAt < SETTLING_MS && isCutOff(targets, floor));
      if (targets.length > 0 && isDue && (isFirst || isMissing)) {
        bringIntoView(targets, floor);
        broughtAt = now;
      }
      setRect((current) => (sameRect(current, next) ? current : next));
      setIsUnderCard(isUnder);
      frame = requestAnimationFrame(follow);
    };
    let frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [step?.id, step?.target, isPhone, cardRef]);

  return { rect, isUnderCard };
}

function sameRect(left: TargetRect | null, right: TargetRect | null): boolean {
  if (!left || !right) return left === right;
  return (
    Math.abs(left.left - right.left) < 0.5 &&
    Math.abs(left.top - right.top) < 0.5 &&
    Math.abs(left.width - right.width) < 0.5 &&
    Math.abs(left.height - right.height) < 0.5
  );
}
