import type { CSSProperties } from "react";
import {
  callOffTicks,
  formatCallOffClock as clock,
  formatCallOffHours as hours,
} from "@dubgrid/schedule-core";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type { HomeCallOffPart } from "./homeShiftCardModel";

const STRIPES =
  "repeating-linear-gradient(135deg, var(--dg-color-danger) 0 2px, var(--dg-color-danger-bg) 2px 5px)";

type Piece = (HomeCallOffPart & { gap?: false }) | { gap: true; start: number; end: number };

/** "Sick: 11:00 AM to 3:00 PM, 4h". The names on the bar cut off on a short stretch. */
function pieceHint(part: HomeCallOffPart) {
  return hint(
    `${part.name}: ${clock(part.start)} to ${clock(part.end)}, ${hours(part.end - part.start)}`,
  );
}

/**
 * A partly called-off shift's scheduled time as one bar: worked solid, the
 * absence striped. Stretches whose times touch join with no gap and their
 * shared time is named once, at the seam; a break stays open.
 */
export default function CallOffBar({
  parts,
  live = false,
}: {
  parts: readonly HomeCallOffPart[];
  /** On duty: the worked stretch reads green, as the progress bar does. */
  live?: boolean;
}) {
  const pieces: Piece[] = [];
  parts.forEach((part, index) => {
    const previous = parts[index - 1];
    if (previous && part.start > previous.end) {
      pieces.push({ gap: true, start: previous.end, end: part.start });
    }
    pieces.push(part);
  });
  const start = pieces[0].start;
  const span = pieces[pieces.length - 1].end - start;
  const left = (minutes: number) => `${((minutes - start) / span) * 100}%`;
  const ticks = callOffTicks(parts).map((tick) => ({
    at: tick.at,
    seam: tick.align === "seam",
    shift: tick.align === "start" ? "0" : tick.align === "end" ? "-100%" : "-50%",
  }));
  const radius = (index: number) => {
    const open = index === 0 || pieces[index - 1].gap;
    const close = index === pieces.length - 1 || pieces[index + 1].gap;
    return `${open ? 4 : 0}px ${close ? 4 : 0}px ${close ? 4 : 0}px ${open ? 4 : 0}px`;
  };
  const label = parts.map((part) => `${part.name} ${clock(part.start)} to ${clock(part.end)}`);
  const row: CSSProperties = { display: "flex", fontSize: 12, lineHeight: "16px" };

  return (
    <div
      role="img"
      aria-label={label.join(", ")}
      data-testid="home-shift-card-call-off"
      style={{ display: "flex", flexDirection: "column", gap: 5 }}
    >
      <div aria-hidden style={row}>
        {pieces.map((piece, index) => {
          const name = (
            <span
              key={`${piece.start}-name`}
              style={{
                flex: `${piece.end - piece.start} 1 0`,
                minWidth: 0,
                overflow: "hidden",
                textAlign: piece.gap ? "center" : index === pieces.length - 1 ? "right" : "left",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {piece.gap ? null : (
                <>
                  <span
                    style={{
                      color:
                        piece.kind === "absent"
                          ? "var(--dg-color-danger)"
                          : "var(--dg-color-text-secondary)",
                      fontWeight: 600,
                    }}
                  >
                    {piece.name}
                  </span>
                  <span style={{ color: "var(--dg-color-text-muted)" }}>
                    {` · ${hours(piece.end - piece.start)}`}
                  </span>
                </>
              )}
            </span>
          );
          return piece.gap ? (
            name
          ) : (
            <Hint key={`${piece.start}-name`} content={pieceHint(piece)}>
              {name}
            </Hint>
          );
        })}
      </div>
      <div aria-hidden style={{ display: "flex", height: 8 }}>
        {pieces.map((piece, index) => {
          const bar = (
            <span
              key={`${piece.start}-bar`}
              style={
                piece.gap
                  ? {
                      alignSelf: "center",
                      borderTop: "1.5px dashed var(--dg-color-border-strong)",
                      flex: `${piece.end - piece.start} 1 0`,
                      margin: "0 6px",
                    }
                  : {
                      background:
                        piece.kind === "absent"
                          ? STRIPES
                          : live
                            ? "var(--dg-color-success)"
                            : "var(--dg-color-text-subtle)",
                      borderRadius: radius(index),
                      flex: `${piece.end - piece.start} 1 0`,
                    }
              }
            />
          );
          return piece.gap ? (
            bar
          ) : (
            <Hint key={`${piece.start}-bar`} content={pieceHint(piece)}>
              {bar}
            </Hint>
          );
        })}
      </div>
      <div
        aria-hidden
        className="dg-tabular-nums"
        style={{ height: 16, position: "relative", fontSize: 12, lineHeight: "16px" }}
      >
        {ticks.map((tick) => (
          <span
            key={`${tick.at}-${tick.shift}`}
            style={{
              color: tick.seam ? "var(--dg-color-text-primary)" : "var(--dg-color-text-muted)",
              fontWeight: tick.seam ? 600 : 400,
              left: left(tick.at),
              position: "absolute",
              top: 0,
              transform: `translateX(${tick.shift})`,
              whiteSpace: "nowrap",
            }}
          >
            {clock(tick.at)}
          </span>
        ))}
      </div>
    </div>
  );
}
