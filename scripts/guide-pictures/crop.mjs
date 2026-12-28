import { measure } from "./measure.mjs";
import { contentOf, cornerOf, settle } from "./settle.mjs";

/** Clear space between a part a crop ends at and the crop's edge. */
const ROOM = 12;

const inside = (box, [left, top, width, height]) => ({
  left: Math.max(box.left, left),
  top: Math.max(box.top, top),
  right: Math.min(box.right, left + width),
  bottom: Math.min(box.bottom, top + height),
});

/**
 * Measures every Help picture of one screen: its crop, the corner its topic's
 * card shows, and the box of each numbered part, all from the screen's own corner.
 */
export async function cropScreen(page, pictures, { crop: [x, y, width, height], root, pieces }) {
  const content = contentOf(pieces);
  const result = {};
  for (const [name, { points = {}, around, corner, ...edges }] of Object.entries(pictures)) {
    const targets = {
      ...Object.fromEntries(
        Object.entries(points).map(([key, target]) => [`point ${key}`, target]),
      ),
      ...edges,
    };
    const boxes = await page.evaluate(
      ([source, wanted, selector]) => new Function(`return ${source}`)()(wanted, selector),
      [measure.toString(), targets, root],
    );
    const at = Object.fromEntries(
      Object.entries(boxes).map(([key, box]) => [
        key,
        box && {
          left: box.left - x,
          top: box.top - y,
          right: box.right - x,
          bottom: box.bottom - y,
        },
      ]),
    );
    for (const [key, box] of Object.entries(at)) {
      if (!box) console.warn(`::warning::Help's picture ${name} can't find its ${key} any more`);
    }
    const parts = Object.keys(points)
      .map((key) => at[`point ${key}`])
      .filter(Boolean);
    const frame =
      around === undefined || !parts.length
        ? {
            left: at.left ? at.left.left - ROOM : 0,
            top: at.top ? at.top.top - ROOM : 0,
            right: at.right ? at.right.right : width,
            bottom: at.bottom ? at.bottom.bottom + ROOM : height,
          }
        : {
            left: Math.min(...parts.map((box) => box.left)) - around,
            top: Math.min(...parts.map((box) => box.top)) - around,
            right: Math.max(...parts.map((box) => box.right)) + around,
            bottom: Math.max(...parts.map((box) => box.bottom)) + around,
          };
    const settled = settle(frame, content, [width, height]);
    result[name] = {
      crop: settled,
      ...(settled[1] + settled[3] < height - ROOM && { goesOn: true }),
      ...(corner && { corner: cornerOf(settled, content, corner) }),
      ...(Object.keys(points).length && {
        points: Object.fromEntries(
          Object.keys(points).map((key) => {
            const box = at[`point ${key}`];
            if (!box) return [key, null];
            const { left, top, right, bottom } = inside(box, settled);
            if (right - left < 4 || bottom - top < 4) {
              console.warn(`::warning::Help's picture ${name} leaves out its point ${key}`);
              return [key, null];
            }
            return [key, [left, top, right - left, bottom - top].map(Math.round)];
          }),
        ),
      }),
    };
  }
  return result;
}
