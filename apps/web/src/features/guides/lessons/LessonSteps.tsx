"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { CoachView } from "../CoachView";
import { findTargets } from "../coach-steps";
import { ButtonLoading } from "@/components/ButtonSpinner";
import {
  canUse,
  findUsed,
  isStepDone,
  partCount,
  pressFor,
  readTarget,
  type LessonStep,
  type StepWords,
} from "./lesson";

const CHECK_MS = 150;
/** A step with nothing left to point at is passed over, or says so. */
const MISSING_MS = 5_000;
/** Saving takes what a step points at away before the page shows it is done. */
const SAVING_MS = 60_000;
/** Help is offered once someone has been on a step this long. */
const HELP_MS = 15_000;
/** Time for the page to answer help before it can be pressed again. */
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
 * Teaches by doing: each step says what something is and what to do with it,
 * then waits for the person to do it. Help comes only to someone who is stuck.
 */
export function LessonSteps({ steps, onDone, onEnd }: LessonStepsProps) {
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const previous = steps[index - 1];
  const [isStuck, setIsStuck] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [isFilled, setIsFilled] = useState(false);
  const [isHelpOffered, setIsHelpOffered] = useState(false);
  const [words, setWords] = useState<StepWords | null>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const wordsId = `${useId()}-${step.id}`;
  /** Waits for the person: Next can't pass it. */
  const isAsked = step.done !== undefined || step.fills !== undefined;

  const goTo = (next: number) => {
    setIsStuck(false);
    setIsPressed(false);
    setIsFilled(false);
    setIsHelpOffered(false);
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
    let waitingSince = Infinity;
    // Someone still typing isn't stuck.
    const onInput = () => (waitingSince = performance.now());
    window.addEventListener("input", onInput, true);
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
        waitingSince = performance.now();
        if (step.words) setWords(step.words());
      }
      if (performance.now() - waitingSince > HELP_MS) setIsHelpOffered(true);
      if (isDrawn || document.querySelector(BUSY) !== null) {
        lastSeen = performance.now();
        setIsStuck(false);
      } else if (performance.now() - lastSeen > patience) {
        // Something typed can be saved before Next is pressed.
        if (done) setIsStuck(true);
        else goOn();
      }
    }, CHECK_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("input", onInput, true);
    };
  }, [step]);

  // Focus goes to what the step has them use, so a keyboard does it too, and a
  // screen reader reads the step's words with it.
  useEffect(() => {
    if (!isAsked) return;
    let used: HTMLElement | null = null;
    const timer = setInterval(() => {
      if (used?.isConnected) return;
      const next = findTargets(step).length > 0 ? findUsed(step) : null;
      if (!next) return;
      // The page can redraw it; by then focus may be somewhere they chose.
      if (!used || document.activeElement === document.body) next.focus({ preventScroll: true });
      used = next;
      used.setAttribute("aria-describedby", wordsId);
      used.dataset.coachUsed = findTargets(step).includes(used) ? "ringed" : "";
    }, CHECK_MS);
    return () => {
      clearInterval(timer);
      delete used?.dataset.coachUsed;
      if (used?.getAttribute("aria-describedby") === wordsId) {
        used.removeAttribute("aria-describedby");
      }
    };
  }, [step, isAsked, wordsId]);

  // A second press could undo the first, so help rests until the page answers.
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

  const back = previous && (!previous.done || step.undo) ? goBack : null;
  const canHelp = isAsked && isHelpOffered && !isFilled && !isStuck;

  return (
    <CoachView
      // A panel the page opens makes everything already there inert, so each
      // step's card is a new one.
      key={step.id}
      step={shown}
      count={partCount(steps, step)}
      endLabel="End lesson"
      onEnd={onEnd}
      act={isStuck ? undefined : shown.act}
      wordsId={wordsId}
      actionRef={isAsked ? undefined : actionRef}
      isTargetLive={isAsked || step.isOptional === true}
      isShownWithoutTarget={isStuck}
      quietActions={
        canHelp || (back && step.done) ? (
          <>
            {back && step.done ? (
              <Button type="button" className="dg-coach__link" onClick={back}>
                Back
              </Button>
            ) : null}
            {canHelp ? (
              <Button
                type="button"
                className="dg-coach__link"
                disabled={isPressed}
                onClick={() => {
                  setIsPressed(true);
                  pressFor(step);
                }}
              >
                <ButtonLoading loading={isPressed}>Do this step for me</ButtonLoading>
              </Button>
            ) : null}
          </>
        ) : null
      }
      actions={
        step.done ? null : (
          <>
            {back ? (
              <Button type="button" className="dg-btn dg-btn-secondary" onClick={back}>
                Back
              </Button>
            ) : null}
            <Button
              ref={actionRef}
              type="button"
              className="dg-btn dg-btn-primary"
              disabled={step.fills !== undefined && !isFilled}
              onClick={() => goTo(index + 1)}
            >
              {index === steps.length - 1 ? "Finish" : "Next"}
            </Button>
          </>
        )
      }
    />
  );
}
