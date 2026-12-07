"use client";

import * as React from "react";

/**
 * The chrome of every hover card and tooltip: fill, 1px line, shadow and the
 * pointer drawn as one SVG outline, the way native popovers are drawn. A
 * triangle laid over a CSS border always leaves a seam where the two meet and
 * a shadow that stops at the box; one path has neither.
 *
 * Base UI still decides where the pointer goes. Its arrow element is an
 * invisible probe whose offset is read back and drawn into the outline.
 */
export const ARROW_WIDTH = 18;
export const ARROW_HEIGHT = 8;
const LINE = 1;
const TIP_ROUNDING = 2.5;
const BASE_ROUNDING = 3;
const MIN_HALF_WIDTH = 4;
// Room around the card for the pointer and the shadow, so neither is clipped
// by the SVG's own box.
const BLEED = 48;

type Side = "top" | "bottom" | "left" | "right";
type LogicalSide = Side | "inline-start" | "inline-end";

/** Which edge of the card the pointer leaves from, and where along it. */
export interface PointerPlacement {
  /** The side the card opened on: "top" puts the pointer on its bottom edge. */
  side: Side;
  /** Distance from the edge's start (left or top) to the tip, in px. */
  center: number;
}

type Pt = readonly [number, number];

const fmt = (n: number) => Number(n.toFixed(2));

function along(from: Pt, to: Pt, distance: number): Pt {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  return [from[0] + (dx / length) * distance, from[1] + (dy / length) * distance];
}

/** Line to just before `v`, then curve through it, so the corner is soft. */
function softCorner(prev: Pt, v: Pt, next: Pt, rounding: number): string {
  const a = along(v, prev, rounding);
  const b = along(v, next, rounding);
  return `L${fmt(a[0])} ${fmt(a[1])}Q${fmt(v[0])} ${fmt(v[1])} ${fmt(b[0])} ${fmt(b[1])}`;
}

/** The pointer's three corners, walked in the outline's clockwise order. */
function pointer(base1: Pt, tip: Pt, base2: Pt): string {
  const before: Pt = [base1[0] - (base2[0] - base1[0]), base1[1] - (base2[1] - base1[1])];
  const after: Pt = [base2[0] + (base2[0] - base1[0]), base2[1] + (base2[1] - base1[1])];
  return (
    softCorner(before, base1, tip, BASE_ROUNDING) +
    softCorner(base1, tip, base2, TIP_ROUNDING) +
    softCorner(tip, base2, after, BASE_ROUNDING)
  );
}

/**
 * The card's outline, clockwise from the top-left corner, in the card's own
 * border-box coordinates. The line is centered half a pixel in, so it covers
 * the same pixels a 1px CSS border would.
 */
export function cardOutlinePath({
  width,
  height,
  radius,
  pointer: placement,
}: {
  width: number;
  height: number;
  radius: number;
  pointer: PointerPlacement | null;
}): string {
  const inset = LINE / 2;
  const x0 = inset;
  const y0 = inset;
  const x1 = width - inset;
  const y1 = height - inset;
  const r = Math.max(0, Math.min(radius - inset, (x1 - x0) / 2, (y1 - y0) / 2));
  const edgeLength = placement?.side === "left" || placement?.side === "right" ? height : width;
  // A short edge, such as a one-line tooltip's side, gets a narrower pointer
  // rather than one that runs into the corners.
  const half = Math.min(ARROW_WIDTH / 2, edgeLength / 2 - r - BASE_ROUNDING);
  const margin = r + half + BASE_ROUNDING;
  const fits = !!placement && half >= MIN_HALF_WIDTH;
  const c = fits ? Math.min(Math.max(placement.center, margin), edgeLength - margin) : 0;
  const on = (side: Side) => fits && placement?.side === side;

  let d = `M${fmt(x0 + r)} ${fmt(y0)}`;
  if (on("bottom")) d += pointer([c - half, y0], [c, y0 - ARROW_HEIGHT], [c + half, y0]);
  d += `L${fmt(x1 - r)} ${fmt(y0)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1)} ${fmt(y0 + r)}`;
  if (on("left")) d += pointer([x1, c - half], [x1 + ARROW_HEIGHT, c], [x1, c + half]);
  d += `L${fmt(x1)} ${fmt(y1 - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1 - r)} ${fmt(y1)}`;
  if (on("top")) d += pointer([c + half, y1], [c, y1 + ARROW_HEIGHT], [c - half, y1]);
  d += `L${fmt(x0 + r)} ${fmt(y1)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0)} ${fmt(y1 - r)}`;
  if (on("right")) d += pointer([x0, c + half], [x0 - ARROW_HEIGHT, c], [x0, c - half]);
  d += `L${fmt(x0)} ${fmt(y0 + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0 + r)} ${fmt(y0)}Z`;
  return d;
}

function physicalSide(side: LogicalSide): Side {
  if (side === "inline-start") return "left";
  if (side === "inline-end") return "right";
  return side;
}

type ProbeProps = React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLElement> };

function PointerProbe({
  side,
  uncentered,
  onPlace,
  style,
  ...props
}: ProbeProps & {
  side: LogicalSide;
  uncentered: boolean;
  onPlace: (placement: PointerPlacement | null) => void;
}) {
  const physical = physicalSide(side);
  const vertical = physical === "top" || physical === "bottom";
  const offset = vertical ? style?.left : style?.top;
  useLayoutEffect(() => {
    // Base UI measures the arrow against the card's padding box, inside the
    // card's 1px border; the outline works in border-box coordinates.
    onPlace(
      uncentered || typeof offset !== "number"
        ? null
        : { side: physical, center: offset + LINE + ARROW_WIDTH / 2 },
    );
  }, [onPlace, offset, physical, uncentered]);
  return (
    <span
      {...props}
      style={{
        ...style,
        width: ARROW_WIDTH,
        height: ARROW_WIDTH,
        visibility: "hidden",
        pointerEvents: "none",
      }}
    />
  );
}

const useLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

function CardOutline({ placement }: { placement: PointerPlacement | null }) {
  const ref = React.useRef<SVGSVGElement | null>(null);
  const [box, setBox] = React.useState<{ width: number; height: number; radius: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const card = ref.current?.parentElement;
    if (!card) return;
    const measure = () => {
      // offsetWidth ignores the opening zoom's transform; the outline scales
      // with the card instead of being redrawn every frame.
      const next = {
        width: card.offsetWidth,
        height: card.offsetHeight,
        radius: parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0,
      };
      setBox((prev) =>
        prev &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.radius === next.radius
          ? prev
          : next,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={ref}
      aria-hidden="true"
      data-slot="card-outline"
      width={box ? box.width + BLEED * 2 : 0}
      height={box ? box.height + BLEED * 2 : 0}
      style={{
        position: "absolute",
        left: -LINE - BLEED,
        top: -LINE - BLEED,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "visible",
        filter: "var(--card-shadow-filter)",
      }}
    >
      {box ? (
        <path
          transform={`translate(${BLEED} ${BLEED})`}
          d={cardOutlinePath({ ...box, pointer: placement })}
          fill="var(--dg-color-surface)"
          stroke="var(--dg-color-border)"
          strokeWidth={LINE}
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

/** A `sideOffset` measured to the pointer's tip, as Base UI's offset to the card. */
export function pointerGap<Offset extends (...args: never[]) => number>(
  gap: number | Offset,
): number | Offset {
  if (typeof gap === "number") return gap + ARROW_HEIGHT;
  return ((...args: Parameters<Offset>) => gap(...args) + ARROW_HEIGHT) as Offset;
}

/**
 * Styles that hand the card's chrome to the outline. The transparent border
 * keeps content exactly where a 1px border put it; `isolation` keeps the
 * outline behind the content but inside the card.
 */
export const CARD_SURFACE_STYLE = {
  position: "relative",
  isolation: "isolate",
  overflow: "visible",
  border: `${LINE}px solid transparent`,
  background: "transparent",
  boxShadow: "none",
} satisfies React.CSSProperties;

/** Wires a Base UI arrow to a card outline. Render `outline` inside the popup. */
export function useCardSurface() {
  const [placement, setPlacement] = React.useState<PointerPlacement | null>(null);
  const place = React.useCallback((next: PointerPlacement | null) => {
    setPlacement((prev) =>
      prev === next || (prev && next && prev.side === next.side && prev.center === next.center)
        ? prev
        : next,
    );
  }, []);
  const renderArrow = React.useCallback(
    (props: ProbeProps, state: { side: LogicalSide; uncentered: boolean }) => (
      <PointerProbe {...props} side={state.side} uncentered={state.uncentered} onPlace={place} />
    ),
    [place],
  );
  return { outline: <CardOutline placement={placement} />, renderArrow };
}
