"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { CoachView } from "./CoachView";
import { findTargets, type CoachStep, type PageView } from "./coach-steps";

/** A view that shows nothing to point at still gets its words. */
const VIEW_MS = 2_000;

interface CoachMarksProps {
  /** Steps worded for the page as it is now; read again before each one. */
  steps: CoachStep[];
  endLabel: string;
  /** Changes the page to the view a step is about. */
  onView?: (view: PageView) => void;
  onDone: () => void;
  onEnd: () => void;
}

/**
 * Walks through a page one highlighted part at a time. The page behind stays
 * visible and can't be used until the walk ends.
 */
export function CoachMarks({ steps, endLabel, onView, onDone, onEnd }: CoachMarksProps) {
  // Only what is on the page when the walk starts, so "2 of 4" stays true.
  // Null until the page this opened with is drawn.
  const [stepIds, setStepIds] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const step = steps.find((candidate) => candidate.id === stepIds?.[index]) ?? null;
  const stepCount = stepIds?.length ?? 0;
  const isLast = index >= stepCount - 1;
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (stepIds) return;
    const frame = requestAnimationFrame(() => {
      const present = steps.filter(
        (candidate) =>
          candidate.isAlwaysShown || candidate.view || findTargets(candidate).length > 0,
      );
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

  const view = step?.view;
  const [drawnView, setDrawnView] = useState<PageView | null>(null);
  const changeView = useEffectEvent((next: PageView) => onView?.(next));
  useEffect(() => {
    if (!view) return;
    changeView(view);
    const timer = setTimeout(() => setDrawnView(view), VIEW_MS);
    return () => clearTimeout(timer);
  }, [view]);

  if (!step) return null;

  return (
    <CoachView
      // A window opened for a step makes everything already there inert.
      key={view}
      step={step}
      count={`${index + 1} of ${stepCount}`}
      endLabel={isLast ? undefined : endLabel}
      onEnd={onEnd}
      isShownWithoutTarget={!view || drawnView === view}
      actionRef={nextRef}
      actions={
        <>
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
        </>
      }
    />
  );
}
