"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/Button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { MOBILE, useMediaQuery } from "@/hooks";
import { StepPicture } from "./GuidePictures";
import {
  bringIntoView,
  findTargets,
  measureTargets,
  type CoachStep,
  type TargetRect,
} from "./coach-steps";

const RING_GAP = 6;

interface CoachMarksProps {
  /** Steps worded for the page as it is now; read again before each one. */
  steps: CoachStep[];
  endLabel: string;
  onDone: () => void;
  onEnd: () => void;
}

/**
 * Walks through a page one highlighted part at a time. The page behind stays
 * visible and can't be used until the walk ends.
 */
export function CoachMarks({ steps, endLabel, onDone, onEnd }: CoachMarksProps) {
  // Only what is on the page when the walk starts, so "2 of 4" stays true.
  // Null until the page this opened with is drawn.
  const [stepIds, setStepIds] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const step = steps.find((candidate) => candidate.id === stepIds?.[index]) ?? null;
  const stepCount = stepIds?.length ?? 0;
  const isLast = index >= stepCount - 1;
  const isPhone = useMediaQuery(MOBILE);
  const cardRef = useRef<HTMLDivElement>(null);
  const rect = useTargetRect(step, isPhone, cardRef);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (stepIds) return;
    const frame = requestAnimationFrame(() => {
      const present = steps.filter((candidate) => findTargets(candidate).length > 0);
      if (present.length === 0) onEnd();
      else setStepIds(present.map((candidate) => candidate.id));
    });
    return () => cancelAnimationFrame(frame);
  }, [stepIds, steps, onEnd]);

  // The browser's Back is the one way off the page while the walk covers it.
  useEffect(() => {
    window.addEventListener("popstate", onEnd);
    return () => window.removeEventListener("popstate", onEnd);
  }, [onEnd]);

  const anchor = useMemo(
    () =>
      rect
        ? {
            getBoundingClientRect: () =>
              new DOMRect(
                rect.left - RING_GAP,
                rect.top - RING_GAP,
                rect.width + RING_GAP * 2,
                rect.height + RING_GAP * 2,
              ),
          }
        : null,
    [rect],
  );

  if (!step) return null;

  const card = (
    <>
      {step.picture && !isPhone ? <StepPicture picture={step.picture} /> : null}
      <div className="dg-coach__top">
        <span className="dg-coach__count">
          {index + 1} of {stepCount}
        </span>
        {!isLast && (
          <Button type="button" className="dg-coach__end" onClick={onEnd}>
            {endLabel}
          </Button>
        )}
      </div>
      <div aria-live="polite">
        <h2 className="dg-coach__title">{step.title}</h2>
        <p className="dg-coach__body">{step.body}</p>
      </div>
      <div className="dg-coach__actions">
        {index > 0 && (
          <Button
            type="button"
            className="dg-btn dg-btn-secondary"
            onClick={() => setIndex(index - 1)}
          >
            Back
          </Button>
        )}
        <Button
          ref={nextRef}
          type="button"
          className="dg-btn dg-btn-primary"
          onClick={() => (isLast ? onDone() : setIndex(index + 1))}
        >
          {isLast ? "Done" : "Next"}
        </Button>
      </div>
    </>
  );

  return (
    <>
      {createPortal(
        <div className="dg-coach-layer" data-coach-layer="">
          {rect ? (
            <div
              className="dg-coach-ring"
              style={{
                left: rect.left - RING_GAP,
                top: rect.top - RING_GAP,
                width: rect.width + RING_GAP * 2,
                height: rect.height + RING_GAP * 2,
              }}
            />
          ) : (
            <div className="dg-coach-dim" />
          )}
        </div>,
        document.body,
      )}
      <Popover
        open
        modal="trap-focus"
        onOpenChange={(open, details) => {
          if (!open && details.reason === "escape-key") onEnd();
        }}
      >
        <PopoverContent
          ref={cardRef}
          card={!isPhone}
          anchor={anchor}
          side={step.side}
          sideOffset={4}
          arrowPadding={16}
          collisionPadding={16}
          positionMethod="fixed"
          initialFocus={nextRef}
          aria-label={step.title}
          className={isPhone ? "dg-coach dg-coach--sheet" : "dg-coach"}
          style={{ borderRadius: "var(--dg-radius-xl)" }}
          positionerClassName={isPhone ? "dg-coach-sheet-position" : undefined}
        >
          {card}
        </PopoverContent>
      </Popover>
    </>
  );
}

/**
 * Where the step's target is, brought into view and followed as the page
 * moves. On a phone the card covers the foot of the page, so it ends above it.
 */
function useTargetRect(
  step: CoachStep | null,
  isPhone: boolean,
  cardRef: RefObject<HTMLDivElement | null>,
): TargetRect | null {
  const [rect, setRect] = useState<TargetRect | null>(null);

  useEffect(() => {
    if (!step) return;
    const floor = () =>
      (isPhone && cardRef.current?.getBoundingClientRect().top) || window.innerHeight;
    let frame = requestAnimationFrame(() => {
      bringIntoView(findTargets(step), floor());
      follow();
    });
    const follow = () => {
      // Found again each time: the page can redraw this part of itself.
      const next = measureTargets(findTargets(step), floor());
      setRect((current) => (sameRect(current, next) ? current : next));
      frame = requestAnimationFrame(follow);
    };
    return () => cancelAnimationFrame(frame);
  }, [step?.id, step?.target, isPhone, cardRef]);

  return rect;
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
