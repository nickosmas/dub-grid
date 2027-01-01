"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { findNextPress, isWithinReach } from "./demo-autoplay";

type Playback = "waiting" | "ready" | "playing" | "paused" | "done";
type Tap = { x: number; y: number; isDown: boolean; isHand: boolean };

const LOOK_AGAIN_MS = 250;
const AIM_MS = 800;
const PRESS_MS = 320;
/** A mouse rests on the button, which lights up under it, before it clicks. */
const HOVER_MS = 380;
const CLICK_MS = 130;
/** The mouse clicks beside a button's label, so the label can still be read. */
const BESIDE_LABEL_PX = 60;
const READ_MS = 1700;
/** By then a press has drawn what it opens. */
const SWAP_MS = 80;
/** A finger on the screen may be about to tap, so nothing moves under it. */
const TOUCH_HOLD_MS = 900;

/** The pointing hand a browser shows over anything that can be clicked. */
const HAND =
  "M6 14V4a2 2 0 0 1 4 0v5.2a2 2 0 0 1 4 .8 2 2 0 0 1 4 1 2 2 0 0 1 4 1v2.5a7.5 7.5 0 0 1-7.5 7.5h-2c-2.6 0-4.3-.9-5.8-2.4l-3.5-3.6A2 2 0 0 1 6 14z";

const ARROW = "M2 2v18.2l4.6-4.1 3 7 3.6-1.6-3-6.8h6.3z";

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
  readMs = READ_MS,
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
  /** How long each press is left to be read. */
  readMs?: number;
  /** Given only where the demo is a still: what the picture shows. */
  stillLabel?: string;
  /** Puts the demo back to its start. */
  onReset: () => void;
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

    let pointedAt: HTMLElement | null = null;
    const pointAt = (button: HTMLElement | null) => {
      pointedAt?.removeAttribute("data-pointed");
      pointedAt?.removeAttribute("data-pressed");
      pointedAt = button;
      button?.setAttribute("data-pointed", "");
    };
    let mouseAt = { x: 0, y: 0 };
    /** As in a browser, the mouse is a hand, over a lit button, only where there is one. */
    const settleMouse = () => {
      const stage = stageRef.current?.getBoundingClientRect();
      if (pointer !== "mouse" || !stage) return;
      const under = document
        .elementFromPoint(stage.left + mouseAt.x, stage.top + mouseAt.y)
        ?.closest<HTMLElement>("[data-do]");
      pointAt(under ?? null);
      setTap((last) => last && { ...last, isHand: Boolean(under) });
    };

    const press = (step: string, button: HTMLElement) => {
      pointAt(null);
      if (isWithinReach(button) && Date.now() >= heldUntilRef.current) {
        isAutoPressRef.current = true;
        button.click();
        isAutoPressRef.current = false;
        stepsLeftRef.current = stepsLeftRef.current.filter((left) => left !== step);
      }
      // A finger lifts away; a mouse rests where it clicked until the next button.
      setTap((last) => (pointer === "mouse" && last ? { ...last, isDown: false } : null));
      after(SWAP_MS, () => {
        settleMouse();
        after(readMs, look);
      });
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
      const labelWidth = Number(next.button.dataset.beside ?? BESIDE_LABEL_PX);
      const beside = pointer === "mouse" ? Math.min(labelWidth, target.width * 0.4) : 0;
      const x = Math.round(target.left + target.width / 2 + beside - stage.left);
      const y = Math.round(target.top + target.height / 2 - stage.top);
      mouseAt = { x, y };
      const pressDown = (forMs: number) => {
        next.button.setAttribute("data-pressed", "");
        setTap({ x, y, isDown: true, isHand: true });
        after(forMs, () => press(next.step, next.button));
      };
      pointAt(null);
      setTap({ x, y, isDown: false, isHand: false });
      after(AIM_MS, () => {
        pointAt(next.button);
        if (pointer === "touch") {
          pressDown(PRESS_MS);
          return;
        }
        setTap({ x, y, isDown: false, isHand: true });
        after(HOVER_MS, () => pressDown(CLICK_MS));
      });
    };

    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      pointAt(null);
      setTap(null);
      if (entry?.isIntersecting) after(AIM_MS, look);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      pointAt(null);
      setTap(null);
    };
  }, [isAutoPressRef, playback, pointer, readMs, rootRef]);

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
      onReset();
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
          style={{ translate: `${tap.x}px ${tap.y}px` }}
        >
          {pointer === "mouse" &&
            (tap.isHand ? (
              <svg viewBox="0 0 24 24" width={28} height={28} data-shape="hand">
                <path d={HAND} data-part="shadow" transform="translate(0 1)" />
                <path d={HAND} />
                <path d="M10 9.5V11.5M14 10.5V12M18 11.5V12.8" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 26" width={20} height={26} data-shape="arrow">
                <path d={ARROW} data-part="shadow" transform="translate(0 1)" />
                <path d={ARROW} />
              </svg>
            ))}
        </span>
      )}
      {!isStill && (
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
