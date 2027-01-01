import type { CSSProperties } from "react";

import { PRINT_FIT_LINE } from "@/components/print-fit";
import { printType } from "@/components/print-font-sizes";
import { MentoredGlyph } from "@/components/schedule-grid/MentoredGlyph";
import { PRINT_INK } from "@/components/print-palette";
import { seamBorders, seamRadius, type PillSeam } from "@/lib/attached-pill";
import { fmt12hShort } from "@/lib/utils";

export interface PrintPillWing {
  initials: string;
  background: string;
  color: string;
}

export interface PrintShiftPillProps {
  primaryLabel: string;
  secondaryLabel?: string | null;
  time?: { start: string; end: string } | null;
  /** A time already written out, such as an absence's "Fri 3–7" (item 50d). */
  timeLabel?: string | null;
  background: string;
  color: string;
  border: string;
  /** The other focus area's initials, for a shift worked outside this section. */
  wing?: PrintPillWing | null;
  variant: "single" | "multi";
  isNameMode: boolean;
  /** The grid's mentored M, in the pill's top-right corner. */
  mentored?: boolean;
  /** The cell's schedule notes, as the grid's dots in the pill's bottom-right corner. */
  notes?: readonly PrintNoteDot[];
  /** Edges where this pill touches its neighbour, which drop their border and rounding. */
  seams?: readonly PillSeam[];
  /** Space before this pill when it does not touch the one before it. */
  spacing?: CSSProperties;
}

export interface PrintNoteDot {
  id: number;
  name: string;
  color: string;
  /** Its number in the key, printed in place of its color in black and white. */
  number?: number;
}

// Two dots and then a count, as on the grid.
const PRINT_VISIBLE_NOTE_DOTS = 2;

// The corners are in em so they scale with the chosen print size: the grid's 8px and 6px against
// its 14px names.
export const PRINT_PILL_RADIUS = { single: "0.55em", multi: "0.4em" } as const;

// The grid's code line: the job at three quarters of the code's size (12px
// beside 16px), after a dot with 2px either side. The grid fades both; paper
// keeps them in full ink, since a faded letter this small is hard to read.
export const PRINT_CODE_SEPARATOR = (codeSize: string): CSSProperties => ({
  fontSize: printType(`calc(${codeSize} * 0.75)`),
  fontWeight: 700,
  margin: "0 0.167em",
});
export const PRINT_CODE_JOB = (codeSize: string): CSSProperties => ({
  fontSize: printType(`calc(${codeSize} * 0.75)`),
  fontWeight: 600,
});

// A line that shrinks to fit rather than being cut off (see print-fit.ts).
const FIT_LINE: CSSProperties = { ...PRINT_FIT_LINE, textAlign: "center" };

// Spelled-out names wrap, but only between words; a word too long for the
// pill shrinks instead of breaking.
const FIT_WORDS: CSSProperties = { ...FIT_LINE, whiteSpace: "normal" };

/** A schedule note's mark: the grid's dot, or its number in the key in black and white. */
export function PrintNoteMark({ note, rim }: { note: PrintNoteDot; rim: string }) {
  if (note.number !== undefined) {
    return (
      <span
        data-print-note-number={note.number}
        style={{
          minWidth: "1.5em",
          height: "1.5em",
          padding: "0 0.25em",
          borderRadius: 999,
          border: `1px solid ${PRINT_INK.text}`,
          background: PRINT_INK.surface,
          color: PRINT_INK.text,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: printType(0.55),
          fontWeight: 700,
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        {note.number}
      </span>
    );
  }
  return (
    <span
      data-print-note-dot={note.id}
      style={{
        width: "0.55em",
        height: "0.55em",
        borderRadius: "50%",
        background: note.color,
        // Rimmed in the pill's text colour, so a note the shift's own
        // colour still shows.
        boxShadow: `inset 0 0 0 1px ${rim}`,
        flexShrink: 0,
      }}
    />
  );
}

/** The grid's mentored M, in the pill's top-right corner and in the key. */
export function PrintMentoredMark({ hidden = false }: { hidden?: boolean }) {
  return (
    <span
      data-print-mentored={hidden ? undefined : ""}
      {...(hidden ? { "aria-hidden": true } : { role: "img", "aria-label": "Mentored assignment" })}
      style={{
        width: "max(1.05em, 12px)",
        height: "max(1.05em, 12px)",
        borderRadius: 999,
        background: PRINT_INK.surface,
        border: `1px solid ${PRINT_INK.muted}`,
        color: PRINT_INK.text,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        lineHeight: 1,
        flexShrink: 0,
      }}
    >
      <MentoredGlyph size="max(0.7em, 8px)" />
    </span>
  );
}

/**
 * One printed shift, drawn as the grid draws it. The focus-area wing is a
 * flex item rather than an overlay, so a label can never run underneath it.
 */
export function PrintShiftPill({
  primaryLabel,
  secondaryLabel,
  time,
  timeLabel,
  background,
  color,
  border,
  wing,
  variant,
  isNameMode,
  mentored = false,
  notes = [],
  seams = [],
  spacing,
}: PrintShiftPillProps) {
  const isMulti = variant === "multi";
  const hasTime = !!timeLabel || (!!time && !!(time.start || time.end));
  const hasSecondary = !!secondaryLabel;
  // Notes have a row under the label. The M shares the label's line beside a
  // one-letter code or a spelled-out name, which wraps; a longer code, or one
  // beside another area's initials, has no room for it, so the M takes a row above.
  const markBeside =
    mentored && (isNameMode || (!wing && primaryLabel.length === 1 && !hasSecondary));
  const firstLine = markBeside ? { width: "calc(100% - max(1.15em, 13px))" } : null;
  const markRoom = notes.some((note) => note.number !== undefined)
    ? "1.3em"
    : notes.length > 0
      ? "0.75em"
      : null;
  const primarySize = isNameMode ? (isMulti ? "0.82em" : "0.9em") : isMulti ? "0.95em" : "1.05em";
  const detailSize = isMulti ? "0.7em" : "0.76em";

  return (
    <div
      data-print-pill={variant}
      style={{
        flex: 1,
        minWidth: 0,
        position: "relative",
        display: "flex",
        flexDirection: "row",
        background,
        color,
        ...seamBorders(border, seams),
        borderRadius: seamRadius(PRINT_PILL_RADIUS[variant], seams),
        overflow: "hidden",
        ...spacing,
      }}
    >
      {wing && (
        <span
          data-print-pill-wing="side"
          style={{
            // Initials stack upright, as on the grid, so the wing costs one
            // letter of width; upright glyphs advance about 1.2em, hence the
            // negative spacing.
            flex: "0 0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            writingMode: "vertical-rl",
            textOrientation: "upright",
            whiteSpace: "nowrap",
            background: wing.background,
            color: wing.color,
            fontSize: printType(0.68),
            fontWeight: 600,
            lineHeight: 1,
            letterSpacing: "-0.2em",
            padding: "0.35em 0.2em",
          }}
        >
          {wing.initials}
        </span>
      )}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          position: "relative",
          flexDirection: "column",
          alignItems: "stretch",
          justifyContent: "center",
          gap: "0.1em",
          // Beside another area's initials there is less room for a time.
          padding: isNameMode ? "0.2em 0.3em" : wing ? "0.2em 0.1em" : "0.2em",
          ...(mentored && !markBeside ? { paddingTop: "calc(max(1.05em, 12px) + 2px)" } : null),
          ...(markRoom ? { paddingBottom: markRoom } : null),
          lineHeight: 1.15,
        }}
      >
        {mentored && (
          <span style={{ position: "absolute", right: 1, top: 1 }}>
            <PrintMentoredMark />
          </span>
        )}
        {notes.length > 0 && (
          <span
            data-print-indicators="true"
            role="img"
            aria-label={`Schedule notes: ${notes.map((note) => note.name).join(", ")}`}
            style={{
              position: "absolute",
              right: "0.15em",
              bottom: "0.15em",
              display: "flex",
              alignItems: "center",
              gap: "0.15em",
            }}
          >
            {notes.slice(0, PRINT_VISIBLE_NOTE_DOTS).map((note) => (
              <PrintNoteMark key={note.id} note={note} rim={color} />
            ))}
            {notes.length > PRINT_VISIBLE_NOTE_DOTS && (
              <span
                data-print-note-more={notes.length - PRINT_VISIBLE_NOTE_DOTS}
                style={{ fontSize: printType(0.55), fontWeight: 700, lineHeight: 1, color }}
              >
                +{notes.length - PRINT_VISIBLE_NOTE_DOTS}
              </span>
            )}
          </span>
        )}
        {isNameMode ? (
          <>
            <span data-print-fit="" style={{ ...FIT_WORDS, ...firstLine }}>
              <span style={{ fontSize: printType(primarySize), fontWeight: 600 }}>
                {primaryLabel}
              </span>
            </span>
            {hasSecondary && (
              <span data-print-fit="" style={FIT_LINE}>
                <span style={{ fontSize: printType(detailSize), fontWeight: 600 }}>
                  {secondaryLabel}
                </span>
              </span>
            )}
          </>
        ) : (
          <span data-print-fit="" style={{ ...FIT_LINE, ...firstLine }}>
            <span style={{ fontSize: printType(primarySize), fontWeight: 600 }}>
              {primaryLabel}
            </span>
            {hasSecondary && (
              <>
                <span aria-hidden="true" style={PRINT_CODE_SEPARATOR(primarySize)}>
                  ·
                </span>
                <span style={PRINT_CODE_JOB(primarySize)}>{secondaryLabel}</span>
              </>
            )}
          </span>
        )}
        {hasTime && (
          <span data-print-fit="" style={FIT_LINE}>
            <span
              style={{
                fontSize: printType(detailSize),
                fontWeight: 500,
                wordSpacing: wing ? "-0.2em" : "-0.12em",
              }}
            >
              {timeLabel ?? `${fmt12hShort(time!.start)} - ${fmt12hShort(time!.end)}`}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
