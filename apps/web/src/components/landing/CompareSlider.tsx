"use client";

import { useRef, type ReactNode } from "react";

const START = 46;

/** Drag the handle to wipe between the spreadsheet and the same weeks in DubGrid. */
export function CompareSlider({ before, after }: { before: ReactNode; after: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={stageRef} className="landing-compare">
      <div aria-hidden="true">{before}</div>
      <div role="img" aria-label="The same two weeks in DubGrid" className="landing-compare-after">
        {after}
      </div>
      <input
        className="landing-compare-range"
        type="range"
        min="0"
        max="100"
        step="0.5"
        defaultValue={START}
        aria-label="Drag to compare the spreadsheet with DubGrid"
        // Straight to the style: a render per pixel would redraw both schedules.
        onInput={(event) =>
          stageRef.current?.style.setProperty("--split", `${event.currentTarget.value}%`)
        }
      />
      <div className="landing-compare-handle" aria-hidden="true">
        <span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25">
            <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  );
}
