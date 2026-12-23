import type { ReactNode } from "react";

import { CALLED_OFF, type CellMark, type Note } from "./spreadsheet-rows";

const SCRIBBLE = "M6 28 9 14 13 31 17 13 21 30 24 14 28 30M4 23Q17 17 30 22";
const RUBBED = "M14 13 58 10M17 18 61 14M13 22 57 19M18 27 62 23M15 32 58 28";
const WHITE_OUT = "M13 13q8-6 22-4 16-3 27 1 5 8 0 13 3 7-8 9-17 4-31 1-14 1-13-8-4-6 3-12Z";
const BRUSHED = "M19 17q18-4 38 0M18 26q20 4 36 1";
const CIRCLES = {
  tally: "M16 11C44 3 76 11 72 24 66 40 12 40 6 25 4 12 30 6 54 8",
  cell: "M25 12C48 5 63 14 57 23 51 32 22 32 19 22 18 14 30 9 45 10",
  "two-rows": "M22 6C46-6 66 24 60 52 54 82 22 80 17 50 14 24 26 2 45 1",
  "top-line": "M17-4C54-11 77 1 69 9 61 17 11 17 7 7 5-1 27-6 50-6",
};
const ARROWS = {
  swap: "M67 8Q79 36 67 71M61 16 67 8 74 15M60 65 67 71 73 63",
  "next-row": "M13 40Q3 53 13 66M5 63 13 66 14 57",
  "two-rows-down": "M68 42Q80 66 66 97M64 87 66 97 74 91",
};

/** Handwriting over a cell. It scales with the cell, and may run past its edge. */
export function Ink({
  children,
  atBottom = false,
  height = 44,
}: {
  children: ReactNode;
  atBottom?: boolean;
  height?: number;
}) {
  return (
    <svg
      className="landing-ink"
      viewBox={`0 ${22 - height / 2} 76 ${height}`}
      preserveAspectRatio={atBottom ? "xMidYMax meet" : "xMidYMid meet"}
    >
      {children}
    </svg>
  );
}

export function PenLine({ path, pen }: { path: string; pen: Note["pen"] | "ink" }) {
  return <path className={`landing-pen-line landing-pen-${pen}`} d={path} />;
}

export function TallyCircle() {
  return <PenLine path={CIRCLES.tally} pen="ink" />;
}

export function PenText({ text, pen, x = 38, y = 40, size = 19, tilt = -4 }: PenTextProps) {
  return (
    <text
      className={`landing-pen landing-pen-${pen}`}
      x={x}
      y={y}
      fontSize={size}
      transform={`rotate(${tilt} ${x} ${y})`}
    >
      {text}
    </text>
  );
}
type PenTextProps = Note & { y?: number; tilt?: number };

/** What the pen did to one cell. */
export function CellInk({ mark, text }: { mark: CellMark; text: string }) {
  const { was, note, circle, arrow } = mark;
  return (
    <>
      {(was || circle || arrow) && (
        <Ink>
          {was && <Correction was={was} text={text} mark={mark} />}
          {circle && <PenLine path={CIRCLES[circle]} pen="red" />}
          {arrow && <PenLine path={ARROWS[arrow]} pen={arrow === "swap" ? "red" : "blue"} />}
        </Ink>
      )}
      {note && (
        <Ink atBottom>
          <PenText y={42} {...note} />
        </Ink>
      )}
    </>
  );
}

function Correction({ was, text, mark }: { was: string; text: string; mark: CellMark }) {
  if (text === CALLED_OFF) {
    return (
      <>
        <text className="landing-ink-typed" x="17" y="27" fontSize="14">
          {was}
        </text>
        <PenLine path={SCRIBBLE} pen="red" />
        <PenText text={text} pen="red" x={52} y={mark.note ? 24 : 29} size={23} tilt={-7} />
      </>
    );
  }
  if (mark.isWhitedOut) {
    return (
      <>
        <path className="landing-white-out" d={WHITE_OUT} />
        <path className="landing-brushed" d={BRUSHED} />
        <PenText text={text} pen="blue" y={31} size={31} />
      </>
    );
  }
  return (
    <>
      <path className="landing-rubbed" d={RUBBED} />
      <text className="landing-ink-typed landing-ink-ghost" x="26" y="27" fontSize="14">
        {was}
      </text>
      <PenText text={text} pen="blue" x={47} y={31} size={31} />
    </>
  );
}

/** What happened to the page itself: tape, folds and somebody's coffee. */
export function PageWear() {
  return (
    <>
      <svg className="landing-page-wear landing-wide" viewBox="0 0 1280 752">
        <path className="landing-fold" d="M0 419H1280M690 0V752" />
        <path className="landing-tape" d="M320 0 424-5 426 20 321 25Z" />
        <CoffeeRing x={470} y={600} />
      </svg>
      <svg className="landing-page-wear landing-narrow" viewBox="0 0 340 655">
        <path className="landing-fold" d="M0 324H340" />
        <path className="landing-tape" d="M230 0 334-5 336 3 231 4Z" />
        <CoffeeRing x={250} y={545} />
      </svg>
    </>
  );
}

function CoffeeRing({ x, y }: { x: number; y: number }) {
  return (
    <g className="landing-coffee" transform={`translate(${x} ${y})`}>
      <circle r="62" strokeWidth="7" opacity=".26" />
      <circle r="65" strokeWidth="2" opacity=".42" />
      <path d="M-58 16a60 60 0 0 0 82 40" strokeWidth="10" opacity=".2" />
      <circle cx="84" cy="-46" r="2" strokeWidth="4" opacity=".35" />
    </g>
  );
}
