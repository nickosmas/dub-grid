"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { AutoplayDemo } from "./AutoplayDemo";
import { DEMO_STEPS, REQUEST_STILLS } from "./demo-autoplay";
import { applyDemoAction, matchesDemoCondition, type DemoState } from "./landing-demo-state";
import { useIsStill } from "./use-is-still";

const ANNOUNCEMENTS: Record<string, string> = {
  "trade=waiting&mine=&note=swap-asked": "Swap accepted. It's waiting for a manager.",
  "trade=done&mine=&note=": "Swap declined.",
  "trade=done&card=&mine=&note=swap-approved": "Swap approved. Ava Nguyen is notified.",
  "trade=done&card=&mine=&note=swap-rejected": "Swap declined. Ava Nguyen is notified.",
  "claim=waiting&mine=&note=claim-asked": "Shift claimed. It's waiting for a manager.",
  "claim=&mine=&note=": "Request canceled.",
  "claim=done&card=&mine=&note=claim-approved": "Request approved. Ava Nguyen is notified.",
  "claim=&card=&mine=&note=claim-rejected": "Request declined. Ava Nguyen is notified.",
  "perm=y": "Publish schedule is on.",
  "perm=": "Publish schedule is off.",
};

function showPieces(root: Element, state: DemoState) {
  for (const piece of root.querySelectorAll<HTMLElement>("[data-if]")) {
    piece.hidden = !matchesDemoCondition(state, piece.dataset.if ?? "");
  }
}

/**
 * Makes the buttons inside captured screens work. The markup is static, so the
 * state shows by hiding and revealing its `data-if` pieces rather than by React.
 */
export function LandingDemo({
  label,
  className,
  demo,
  children,
}: {
  label: string;
  className?: string;
  /** Which presses it plays on its own. */
  demo: "requests" | "permission";
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<DemoState>({});
  const isAutoPressRef = useRef(false);
  const [announcement, setAnnouncement] = useState("");

  // A single switch fits any screen, so only the two phones ever hold still.
  const isTooSmall = useIsStill();
  const isStill = demo === "requests" && isTooSmall;

  function show(state: DemoState) {
    stateRef.current = state;
    if (rootRef.current) showPieces(rootRef.current, state);
  }

  useEffect(() => {
    const root = rootRef.current;
    if (!root || demo !== "requests") return;
    stateRef.current = {};
    root.querySelectorAll(".landing-phone").forEach((phone, index) => {
      showPieces(phone, isStill ? applyDemoAction({}, REQUEST_STILLS[index]) : {});
    });
  }, [demo, isStill]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const root = rootRef.current;
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    const action = button?.dataset.do;
    if (!root || !button || !action) return;

    show(applyDemoAction(stateRef.current, action));
    if (isAutoPressRef.current) return;
    setAnnouncement(ANNOUNCEMENTS[action] ?? "");

    // The pressed button has usually just gone, and focus with it.
    if (button.closest("[hidden]")) {
      const twin = [...root.querySelectorAll<HTMLElement>('[data-do][role="switch"]')].find(
        (candidate) => candidate.offsetParent !== null,
      );
      (twin ?? root).focus({ preventScroll: true });
    }
  }

  return (
    <AutoplayDemo
      rootRef={rootRef}
      isAutoPressRef={isAutoPressRef}
      steps={DEMO_STEPS[demo]}
      pointer={demo === "requests" ? "touch" : "mouse"}
      stillLabel={
        isStill
          ? "Requests in the DubGrid app: a staff member accepts a swap, and a manager approves it"
          : undefined
      }
      onReset={demo === "requests" ? () => show({}) : undefined}
    >
      <div
        ref={rootRef}
        role="group"
        aria-label={label}
        tabIndex={-1}
        className={className}
        onClick={handleClick}
      >
        {children}
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </div>
    </AutoplayDemo>
  );
}
