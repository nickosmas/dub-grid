import type * as React from "react";

/**
 * The pointer on a popup card, drawn as part of the card's own outline.
 *
 * Base UI positions the arrow against the positioner, whose box is the card's
 * outer border edge (the popup itself is never positioned). The arrow box is a
 * square so its centering never depends on which side it ends up on. Its
 * triangle is drawn along the box's top edge, pointing up, and the box is
 * rotated for the other sides. The triangle stands `ARROW_HEIGHT` outside the
 * card and reaches exactly `CARD_BORDER` inside it, which paints over the
 * card's border under its base and nothing else, so the card's outline runs
 * into the arrow's and the card's content is never covered.
 */
export const ARROW_WIDTH = 16;
export const ARROW_HEIGHT = 8;
const CARD_BORDER = 1;

type ArrowSide = "top" | "bottom" | "left" | "right" | "inline-start" | "inline-end";

const half = ARROW_WIDTH / 2;
const base = ARROW_HEIGHT + CARD_BORDER;
// The outline is a 1px stroke centered half a pixel in, so its outer edge is
// the triangle's edge and its ends land on the middle of the card's border.
const outline = `M0 ${ARROW_HEIGHT + 0.5}L${half} 0.5L${ARROW_WIDTH} ${ARROW_HEIGHT + 0.5}`;
const fill = `M0 ${base}V${ARROW_HEIGHT + 0.5}L${half} 0.5L${ARROW_WIDTH} ${ARROW_HEIGHT + 0.5}V${base}Z`;

/** Where the arrow sits for each side the card opens on, and how it turns. */
const PLACEMENT: Record<"top" | "bottom" | "left" | "right", React.CSSProperties> = {
  bottom: { top: -ARROW_HEIGHT },
  top: { bottom: -ARROW_HEIGHT, transform: "rotate(180deg)" },
  right: { left: -ARROW_HEIGHT, transform: "rotate(-90deg)" },
  left: { right: -ARROW_HEIGHT, transform: "rotate(90deg)" },
};

function physicalSide(side: ArrowSide): keyof typeof PLACEMENT {
  if (side === "inline-start") return "left";
  if (side === "inline-end") return "right";
  return side;
}

export function popupArrowStyle(state: {
  side: ArrowSide;
  uncentered: boolean;
}): React.CSSProperties {
  return {
    display: state.uncentered ? "none" : "block",
    width: ARROW_WIDTH,
    height: ARROW_WIDTH,
    pointerEvents: "none",
    transformOrigin: "center",
    ...PLACEMENT[physicalSide(state.side)],
  };
}

export const popupArrowRender = (
  <svg
    viewBox={`0 0 ${ARROW_WIDTH} ${ARROW_WIDTH}`}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ overflow: "visible" }}
  >
    <path d={fill} fill="var(--dg-color-surface)" />
    <path
      d={outline}
      stroke="var(--dg-color-border)"
      strokeWidth={CARD_BORDER}
      strokeLinejoin="round"
    />
  </svg>
);
