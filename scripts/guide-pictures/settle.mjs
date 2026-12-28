/** Half a pixel of a border, and the room left after a line of words. */
const SLACK = 2;
/** A card's picture is this much as tall as it is wide. */
const [CARD_FLATTEST, CARD_SHAPE, CARD_TALLEST] = [0.345, 0.365, 0.385];

/** The words, icons, buttons and chips among a screen's pieces; a card or a table may be cut. */
export const contentOf = (pieces) =>
  pieces
    .filter(
      ({ body, w, h }) =>
        /^[^<]*[^<\s]/.test(body) || body.includes("<svg") || (h <= 60 && w <= 400),
    )
    .map(({ x, y, w, h }) => ({ left: x, top: y, right: x + w, bottom: y + h }));

const crosses = (edge, start, end) => start < edge - SLACK && end > edge + SLACK;

/** The largest part of a screen whose edges cut through nothing. */
function limits(content, [width, height]) {
  const end = { left: 0, top: 0, right: width, bottom: height };
  for (let isMoving = true; isMoving;) {
    isMoving = false;
    for (const { left, top, right, bottom } of content) {
      const isOut =
        right <= end.left + SLACK ||
        left >= end.right - SLACK ||
        bottom <= end.top + SLACK ||
        top >= end.bottom - SLACK;
      if (isOut) continue;
      if (crosses(end.bottom, top, bottom)) end.bottom = top;
      else if (crosses(end.right, left, right)) end.right = left;
      else if (crosses(end.top, top, bottom)) end.top = bottom;
      else if (crosses(end.left, left, right)) end.left = right;
      else continue;
      isMoving = true;
    }
  }
  return end;
}

/**
 * Moves each side of a crop out until it cuts through no words, icon or button.
 * A screen that itself ends in the middle of something is cut short of it.
 */
export function settle(frame, content, size) {
  const end = limits(content, size);
  const box = {
    left: Math.max(end.left, frame.left),
    top: Math.max(end.top, frame.top),
    right: Math.min(end.right, frame.right),
    bottom: Math.min(end.bottom, frame.bottom),
  };
  for (let isMoving = true; isMoving;) {
    isMoving = false;
    for (const piece of content) {
      const isAcross = piece.left < box.right - SLACK && piece.right > box.left + SLACK;
      const isDown = piece.top < box.bottom - SLACK && piece.bottom > box.top + SLACK;
      if (!isAcross || !isDown) continue;
      const next = {
        left: crosses(box.left, piece.left, piece.right) ? piece.left - SLACK : box.left,
        top: crosses(box.top, piece.top, piece.bottom) ? piece.top - SLACK : box.top,
        right: crosses(box.right, piece.left, piece.right) ? piece.right + SLACK : box.right,
        bottom: crosses(box.bottom, piece.top, piece.bottom) ? piece.bottom + SLACK : box.bottom,
      };
      next.left = Math.max(end.left, next.left);
      next.top = Math.max(end.top, next.top);
      next.right = Math.min(end.right, next.right);
      next.bottom = Math.min(end.bottom, next.bottom);
      for (const side of Object.keys(box)) {
        if (next[side] === box[side]) continue;
        box[side] = next[side];
        isMoving = true;
      }
    }
  }
  const [left, top] = [Math.floor(box.left), Math.floor(box.top)];
  const [right, bottom] = [Math.ceil(box.right), Math.ceil(box.bottom)];
  return [left, top, Math.min(right, size[0]) - left, Math.min(bottom, size[1]) - top];
}

/** The corner of a crop a topic's card shows, near `wanted` wide and cutting through nothing. */
export function cornerOf([left, top, width, height], content, wanted) {
  const seen = content.filter((piece) => piece.right > left + SLACK && piece.bottom > top + SLACK);
  const cuts = (wide, tall) =>
    seen.filter(
      (piece) =>
        (crosses(left + wide, piece.left, piece.right) && piece.top < top + tall - SLACK) ||
        (crosses(top + tall, piece.top, piece.bottom) && piece.left < left + wide - SLACK),
    ).length;
  let best;
  for (let wide = Math.min(width, 300); wide <= Math.min(width, wanted + 300); wide += 2) {
    for (let tall = Math.ceil(wide * CARD_FLATTEST); tall <= wide * CARD_TALLEST; tall += 2) {
      if (tall > height) break;
      const cost =
        cuts(wide, tall) * 10_000 +
        Math.abs(wide - wanted) +
        Math.abs(tall / wide - CARD_SHAPE) * 100;
      if (!best || cost < best.cost) best = { cost, corner: [left, top, wide, tall] };
    }
  }
  return best.corner;
}
