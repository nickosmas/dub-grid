"use client";

import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { applyDemoAction, matchesDemoCondition, type DemoState } from "./landing-demo-state";

const ANNOUNCEMENTS: Record<string, string> = {
  "trade=waiting": "Swap accepted. It's waiting for a manager.",
  "trade=done": "Swap declined.",
  "trade=done&card=none": "Request answered.",
  "claim=waiting": "Shift claimed. It's waiting for a manager.",
  "claim=": "Request canceled.",
  "claim=done&card=none": "Request approved.",
  "claim=&card=none": "Request rejected.",
  "swap=done&card=none": "Request answered.",
  "perm=y": "Publish schedule is on.",
  "perm=": "Publish schedule is off.",
};

/**
 * Makes the buttons inside captured screens work. The markup is static, so the
 * state shows by hiding and revealing its `data-if` pieces rather than by React.
 */
export function LandingDemo({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<DemoState>({});
  const [announcement, setAnnouncement] = useState("");

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const root = rootRef.current;
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    const action = button?.dataset.do;
    if (!root || !button || !action) return;

    stateRef.current = applyDemoAction(stateRef.current, action);
    for (const piece of root.querySelectorAll<HTMLElement>("[data-if]")) {
      piece.hidden = !matchesDemoCondition(stateRef.current, piece.dataset.if ?? "");
    }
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
  );
}
