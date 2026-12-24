"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { findNextPress, isWithinReach } from "./demo-autoplay";

type Playback = "waiting" | "ready" | "playing" | "paused" | "done";
type Tap = { x: number; y: number; isDown: boolean };

const LOOK_AGAIN_MS = 250;
const AIM_MS = 800;
const PRESS_MS = 320;
/** The mouse clicks beside a button's label, so the label can still be read. */
const BESIDE_LABEL_PX = 60;
const READ_MS = 1700;
/** A finger on the screen may be about to tap, so nothing moves under it. */
const TOUCH_HOLD_MS = 900;

const CONTROL_LABELS: Record<Playback, string> = {
  waiting: "Play demo",
  ready: "Play demo",
  playing: "Pause demo",
  paused: "Play demo",
  done: "Replay demo",
};

/**
 * Plays a demo's presses once as it scrolls into view, and hands over for good
 * once the visitor uses it. With reduced motion it plays only when asked, and
 * as a still it is only a picture.
 */
export function AutoplayDemo({
  rootRef,
  isAutoPressRef,
  steps,
  pointer,
  stillLabel,
  onReset,
  children,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  /** True while a press is the demo's own, so it moves no focus and announces nothing. */
  isAutoPressRef: RefObject<boolean>;
  steps: readonly string[];
  /** What does the pressing: a mouse on a web screen, a finger on a phone. */
  pointer: "mouse" | "touch";
  /** Given only where the demo is a still: what the picture shows. */
  stillLabel?: string;
  /** Puts the demo back to its start. Without it there is no control: one short press. */
  onReset?: () => void;
  children: ReactNode;
}) {
  const isStill = stillLabel !== undefined;
  const stageRef = useRef<HTMLDivElement>(null);
  const stepsLeftRef = useRef(steps);
  const heldUntilRef = useRef(0);
  const [playback, setPlayback] = useState<Playback>("waiting");
  const [tap, setTap] = useState<Tap | null>(null);

  useEffect(() => {
    if (isStill) {
      setPlayback("waiting");
      return;
    }
    const prefersLessMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stepsLeftRef.current = steps;
    setPlayback(prefersLessMotion ? "ready" : "playing");
  }, [isStill, steps]);

  useEffect(() => {
    const root = rootRef.current;
    if (playback !== "playing" || !root || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const after = (delay: number, next: () => void) => {
      timer = setTimeout(next, delay);
    };

    const press = (step: string, button: HTMLElement) => {
      if (isWithinReach(button) && Date.now() >= heldUntilRef.current) {
        isAutoPressRef.current = true;
        button.click();
        isAutoPressRef.current = false;
        stepsLeftRef.current = stepsLeftRef.current.filter((left) => left !== step);
      }
      // A finger lifts away; a mouse rests where it clicked until the next button.
      setTap((last) => (pointer === "mouse" && last ? { ...last, isDown: false } : null));
      after(READ_MS, look);
    };
    const look = () => {
      if (stepsLeftRef.current.length === 0) {
        setPlayback("done");
        return;
      }
      const isHeld = document.hidden || Date.now() < heldUntilRef.current;
      const next = isHeld ? null : findNextPress(root, stepsLeftRef.current, isWithinReach);
      const stage = stageRef.current?.getBoundingClientRect();
      if (!next || !stage) {
        after(LOOK_AGAIN_MS, look);
        return;
      }
      const target = next.button.getBoundingClientRect();
      const beside = pointer === "mouse" ? Math.min(BESIDE_LABEL_PX, target.width * 0.3) : 0;
      const x = target.left + target.width / 2 + beside - stage.left;
      const y = target.top + target.height / 2 - stage.top;
      setTap({ x, y, isDown: false });
      after(AIM_MS, () => {
        setTap({ x, y, isDown: true });
        after(PRESS_MS, () => press(next.step, next.button));
      });
    };

    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      setTap(null);
      if (entry?.isIntersecting) after(AIM_MS, look);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      setTap(null);
    };
  }, [isAutoPressRef, playback, pointer, rootRef]);

  const takeOver = useCallback(() => {
    if (isAutoPressRef.current) return;
    stepsLeftRef.current = [];
    setPlayback("done");
  }, [isAutoPressRef]);

  function handleControl() {
    if (playback === "playing") {
      setPlayback("paused");
      return;
    }
    if (playback === "done") {
      onReset?.();
      stepsLeftRef.current = steps;
    }
    setPlayback("playing");
  }

  return (
    <div
      ref={stageRef}
      className="landing-demo"
      role={isStill ? "img" : undefined}
      aria-label={stillLabel}
    >
      <div
        inert={isStill}
        onClickCapture={takeOver}
        onFocusCapture={takeOver}
        onPointerDownCapture={(event) => {
          // A touch may only be scrolling the page past the demo.
          if (event.pointerType === "mouse") takeOver();
          else heldUntilRef.current = Date.now() + TOUCH_HOLD_MS;
        }}
      >
        {children}
      </div>
      {tap && (
        <span
          aria-hidden="true"
          className="landing-tap"
          data-down={tap.isDown || undefined}
          data-pointer={pointer}
          // The spot is wherever the captured button landed at this width.
          style={{ left: tap.x, top: tap.y }}
        >
          {pointer === "mouse" && (
            <svg viewBox="0 0 20 26" width={24} height={31}>
              <path d="M2 2v18.2l4.6-4.1 3 7 3.6-1.6-3-6.8h6.3z" />
              <path className="landing-click-marks" d="M-2 9h-5M-1.5 -1.5l-4 -4M9 -2v-5" />
            </svg>
          )}
        </span>
      )}
      {onReset && !isStill && (
        <button
          type="button"
          className="landing-demo-control dg-btn dg-btn-ghost"
          data-waiting={playback === "waiting" || undefined}
          onClick={handleControl}
        >
          {CONTROL_LABELS[playback]}
        </button>
      )}
    </div>
  );
}
