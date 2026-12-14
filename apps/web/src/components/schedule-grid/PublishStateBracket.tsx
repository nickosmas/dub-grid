"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { DRAFT_BORDER_COLORS } from "@/lib/colors";
import type { PublishStateRun } from "@/lib/publish-day-states";

const LINE = "var(--dg-color-border-strong)";
const FADE = "40px";
// The tick inset on each side, plus the label's own padding, icon and gap.
const LABEL_CHROME_PX = 8 * 2 + 8 * 2 + 14 + 6;

function lineBackground(run: PublishStateRun): string {
  if (run.openStart && run.openEnd) {
    return `linear-gradient(to right, transparent, ${LINE} ${FADE}, ${LINE} calc(100% - ${FADE}), transparent)`;
  }
  if (run.openStart) return `linear-gradient(to right, transparent, ${LINE} ${FADE})`;
  if (run.openEnd) return `linear-gradient(to right, ${LINE} calc(100% - ${FADE}), transparent)`;
  return LINE;
}

function StateIcon({ state }: { state: PublishStateRun["state"] }) {
  if (state === "unpublished") {
    // The same green dash a draft cell is outlined with.
    return (
      <svg
        width={14}
        height={14}
        viewBox="0 0 24 24"
        fill="none"
        stroke={DRAFT_BORDER_COLORS.new}
        strokeWidth={2.2}
        strokeDasharray="3.2 3"
        aria-hidden="true"
      >
        <circle cx={12} cy={12} r={9} />
      </svg>
    );
  }
  return <CircleCheck size={14} strokeWidth={2.2} aria-hidden="true" />;
}

/**
 * A bracket over a run of days in one publish state. It fades where the run
 * carries on past the days on screen, and shows only its icon when the run is
 * too narrow for its words. A tooltip carries the words then, and any detail
 * such as which days each publish showed.
 */
export function PublishStateBracket({
  run,
  dateRange,
}: {
  run: PublishStateRun;
  /** "Dec 20 - 26", for a screen reader. */
  dateRange: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [iconOnly, setIconOnly] = useState(false);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!box || !text) return;
    const measure = () => setIconOnly(text.scrollWidth > box.clientWidth - LABEL_CHROME_PX);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [run.label]);

  return (
    <div
      ref={boxRef}
      className="dg-publish-bracket"
      data-publish-state={run.state}
      style={{ gridColumn: `${run.start + 2} / span ${run.length}` }}
    >
      <span
        aria-hidden="true"
        className="dg-publish-bracket__line"
        style={{
          left: run.openStart ? 0 : 8,
          right: run.openEnd ? 0 : 8,
          background: lineBackground(run),
        }}
      />
      {!run.openStart && (
        <span aria-hidden="true" className="dg-publish-bracket__tick" style={{ left: 8 }} />
      )}
      {!run.openEnd && (
        <span aria-hidden="true" className="dg-publish-bracket__tick" style={{ right: 8 }} />
      )}
      <Hint
        content={(iconOnly ? [run.label, ...run.details] : run.details).map(hint)}
        side="top"
        disabled={!iconOnly && run.details.length === 0}
      >
        <span
          role="img"
          aria-label={[`${dateRange}: ${run.label}`, ...run.details].join(". ")}
          tabIndex={iconOnly || run.details.length > 0 ? 0 : undefined}
          className="dg-publish-bracket__label"
        >
          <StateIcon state={run.state} />
          <span
            ref={textRef}
            aria-hidden="true"
            className="dg-publish-bracket__text"
            data-hidden={iconOnly ? "true" : undefined}
          >
            {run.label}
          </span>
        </span>
      </Hint>
    </div>
  );
}
