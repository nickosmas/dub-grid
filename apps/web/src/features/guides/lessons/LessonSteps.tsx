"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { CoachView } from "../CoachView";
import { findTargets } from "../coach-steps";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { canUse, isStepDone, partCount, pressFor, readTarget, type LessonStep } from "./lesson";

const CHECK_MS = 150;
/** A step with nothing left to point at is passed over, or says so. */
const MISSING_MS = 5_000;
/** Saving takes what a step points at away before the page shows it is done. */
const SAVING_MS = 60_000;
/** Time for the page to answer Show me before it can be pressed again. */
const PRESSED_MS = 8_000;
/** A panel takes this long to slide away. */
const CLOSING_MS = 300;
/** The page is working, so what a step points at can still turn up. */
const BUSY = '[role="progressbar"], [aria-busy="true"]';

interface LessonStepsProps {
  steps: LessonStep[];
  onDone: () => void;
  onEnd: () => void;
}

/**
 * Teaches by doing: each step says what something is, then waits for the
 * person to use it, or for Show me to use it for them.
 */
export function LessonSteps({ steps, onDone, onEnd }: LessonStepsProps) {
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const previous = steps[index - 1];
  const [isStuck, setIsStuck] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [isFilled, setIsFilled] = useState(false);
  const [words, setWords] = useState<Pick<LessonStep, "title" | "body"> | null>(null);
  const actionRef = useRef<HTMLButtonElement>(null);

  const goTo = (next: number) => {
    setIsStuck(false);
    setIsPressed(false);
    setIsFilled(false);
    setWords(null);
    if (next >= steps.length) onDone();
    else setIndex(next);
  };
  const goOn = useEffectEvent(() => goTo(index + 1));

  useEffect(() => {
    const { done, fills } = step;
    const before = done && "changes" in done ? readTarget(done.changes) : null;
    const patience = done && "leaves" in done ? SAVING_MS : MISSING_MS;
    let lastSeen = performance.now();
    let isRead = false;
    const timer = setInterval(() => {
      if (done && isStepDone(done, before)) {
        clearInterval(timer);
        goOn();
        return;
      }
      if (fills) setIsFilled(canUse(fills.ready));
      const isDrawn = findTargets(step).length > 0;
      if (isDrawn && !isRead) {
        isRead = true;
        if (step.words) setWords(step.words());
      }
      if (isDrawn || document.querySelector(BUSY) !== null) {
        lastSeen = performance.now();
        setIsStuck(false);
      } else if (performance.now() - lastSeen > patience) {
        // Something typed can be saved before Next is pressed.
        if (done) setIsStuck(true);
        else goOn();
      }
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [step]);

  // A second press could undo the first, so Show me rests until the page answers.
  useEffect(() => {
    if (!isPressed) return;
    const timer = setTimeout(() => setIsPressed(false), PRESSED_MS);
    return () => clearTimeout(timer);
  }, [isPressed]);

  const goBack = () => {
    if (!step.undo) {
      goTo(index - 1);
      return;
    }
    document.querySelector<HTMLElement>(`[data-tour="${step.undo}"]`)?.click();
    setTimeout(() => goTo(index - 1), CLOSING_MS);
  };

  useEffect(() => {
    window.addEventListener("popstate", onEnd);
    return () => window.removeEventListener("popstate", onEnd);
  }, [onEnd]);

  // Taken before the page's own panels, which would close on it too.
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      end();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const shown = isStuck
    ? {
        ...step,
        picture: undefined,
        title: "This step isn’t on the page",
        body: "End the lesson and start it again from Learn DubGrid.",
      }
    : { ...step, ...words };

  return (
    <CoachView
      // A panel the page opens makes everything already there inert, so each
      // step's card is a new one.
      key={step.id}
      step={shown}
      count={partCount(steps, step)}
      endLabel="End lesson"
      onEnd={onEnd}
      actionRef={actionRef}
      isTargetLive={step.done !== undefined || step.fills !== undefined}
      isShownWithoutTarget={isStuck}
      actions={
        <>
          {previous && (!previous.done || step.undo) && (
            <Button type="button" className="dg-btn dg-btn-secondary" onClick={goBack}>
              Back
            </Button>
          )}
          {step.done || (step.fills && !isFilled) ? (
            <Button
              ref={actionRef}
              type="button"
              className="dg-btn dg-btn-secondary"
              disabled={isStuck || isPressed}
              onClick={() => {
                setIsPressed(true);
                pressFor(step);
              }}
            >
              <ButtonLoading loading={isPressed}>Show me</ButtonLoading>
            </Button>
          ) : (
            <Button
              ref={actionRef}
              type="button"
              className="dg-btn dg-btn-primary"
              onClick={() => goTo(index + 1)}
            >
              {index === steps.length - 1 ? "Finish" : "Next"}
            </Button>
          )}
        </>
      }
    />
  );
}
