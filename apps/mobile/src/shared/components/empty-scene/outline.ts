/**
 * Dashed outlines with dashes spaced evenly, as a CSS dashed border spaces them.
 *
 * react-native-svg hands a rounded `Rect` to CoreGraphics, whose outline starts
 * at its own point, so a half dash or a doubled gap lands in a corner. Dashed
 * rects and circles are drawn as paths with a known start instead, and each
 * dash pattern is stretched or shrunk a little so it repeats a whole number of
 * times around a closed outline, or starts and ends on a dash along an open
 * one. A rect starts at the middle of its top edge, where a dash is centred,
 * and takes an even number of dashes, so it is symmetric like a CSS border.
 */

type Point = { x: number; y: number };

/** A rect's outline, clockwise from the middle of its top edge. */
export function rectOutline(x: number, y: number, width: number, height: number, rx = 0): string {
  const r = Math.max(0, Math.min(rx, width / 2, height / 2));
  const right = x + width;
  const bottom = y + height;
  const middle = x + width / 2;
  if (r === 0) return `M${middle} ${y}H${right}V${bottom}H${x}V${y}Z`;
  const corner = (toX: number, toY: number) => `A${r} ${r} 0 0 1 ${toX} ${toY}`;
  return [
    `M${middle} ${y}`,
    `H${right - r}`,
    corner(right, y + r),
    `V${bottom - r}`,
    corner(right - r, bottom),
    `H${x + r}`,
    corner(x, bottom - r),
    `V${y + r}`,
    corner(x + r, y),
    "Z",
  ].join("");
}

/** An SVG circle's outline in SVG's own order: from its right, clockwise. */
export function circleOutline(cx: number, cy: number, r: number): string {
  return `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}Z`;
}

/**
 * The length of a path made of absolute M, L, H, V, Z and circular A
 * commands, and whether it closes. Null for anything else, which keeps its
 * dash pattern as written.
 */
export function measurePath(d: string): { length: number; closed: boolean } | null {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  if (!tokens) return null;
  let index = 0;
  const number = () => {
    const value = Number(tokens[index++]);
    if (Number.isNaN(value)) throw new Error("not a number");
    return value;
  };
  let at: Point = { x: 0, y: 0 };
  let start: Point = at;
  let length = 0;
  let closed = false;
  let command = "";
  try {
    while (index < tokens.length) {
      if (/[A-Za-z]/.test(tokens[index])) command = tokens[index++];
      let next: Point;
      switch (command) {
        case "M":
          at = start = { x: number(), y: number() };
          command = "L";
          continue;
        case "L":
          next = { x: number(), y: number() };
          break;
        case "H":
          next = { x: number(), y: at.y };
          break;
        case "V":
          next = { x: at.x, y: number() };
          break;
        case "A": {
          const rx = number();
          const ry = number();
          number();
          const largeArc = number() !== 0;
          number();
          next = { x: number(), y: number() };
          if (rx !== ry) return null;
          length += arcLength(at, next, rx, largeArc);
          at = next;
          continue;
        }
        case "Z":
        case "z":
          length += distance(at, start);
          at = start;
          closed = true;
          continue;
        default:
          return null;
      }
      length += distance(at, next);
      at = next;
    }
  } catch {
    return null;
  }
  return { length, closed };
}

/**
 * A dash pattern of two lengths, adjusted to fit an outline of this length:
 * a whole number of repeats around a closed one (an even number when `even`),
 * a dash at each end of an open one. Anything else is left as written.
 */
export function fitDash(dash: string, length: number, closed: boolean, even = false): string {
  const parts = dash
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 2 || parts.some((part) => !(part > 0)) || !(length > 0)) return dash;
  const [on, off] = parts;
  const period = on + off;
  const step = even ? 2 : 1;
  const scale = closed
    ? length / (Math.max(step, Math.round(length / period / step) * step) * period)
    : length / openSpan(Math.max(1, Math.round((length + off) / period)), on, off);
  return `${round(on * scale)} ${round(off * scale)}`;
}

function openSpan(count: number, on: number, off: number): number {
  return count * on + (count - 1) * off;
}

function arcLength(from: Point, to: Point, r: number, largeArc: boolean): number {
  const chord = distance(from, to);
  if (chord === 0) return 0;
  // SVG grows a radius too small to span the chord to exactly half of it.
  const radius = Math.max(r, chord / 2);
  const small = 2 * Math.asin(Math.min(1, chord / (2 * radius)));
  return radius * (largeArc ? 2 * Math.PI - small : small);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
