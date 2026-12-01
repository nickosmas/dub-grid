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

type Segment =
  | { kind: "line"; from: Point; to: Point; length: number }
  | {
      kind: "arc";
      from: Point;
      to: Point;
      length: number;
      r: number;
      large: boolean;
      sweep: boolean;
      center: Point;
    };

/**
 * A path made of absolute M, L, H, V, Z and circular A commands as its
 * segments, and whether it closes. Null for anything else, which keeps its
 * dash pattern as written.
 */
function parsePath(d: string): { segments: Segment[]; closed: boolean } | null {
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
  const segments: Segment[] = [];
  let closed = false;
  let command = "";
  const line = (to: Point) => {
    const length = distance(at, to);
    if (length > 0) segments.push({ kind: "line", from: at, to, length });
    at = to;
  };
  try {
    while (index < tokens.length) {
      if (/[A-Za-z]/.test(tokens[index])) command = tokens[index++];
      switch (command) {
        case "M":
          at = start = { x: number(), y: number() };
          command = "L";
          break;
        case "L":
          line({ x: number(), y: number() });
          break;
        case "H":
          line({ x: number(), y: at.y });
          break;
        case "V":
          line({ x: at.x, y: number() });
          break;
        case "A": {
          const rx = number();
          const ry = number();
          number();
          const large = number() !== 0;
          const sweep = number() !== 0;
          const to = { x: number(), y: number() };
          if (rx !== ry) return null;
          const chord = distance(at, to);
          if (chord > 0) {
            // SVG grows a radius too small to span the chord to exactly half of it.
            const r = Math.max(rx, chord / 2);
            segments.push({
              kind: "arc",
              from: at,
              to,
              r,
              large,
              sweep,
              center: arcCenter(at, to, r, large, sweep),
              length: arcLength(chord, r, large),
            });
          }
          at = to;
          break;
        }
        case "Z":
        case "z":
          line(start);
          closed = true;
          break;
        default:
          return null;
      }
    }
  } catch {
    return null;
  }
  return { segments, closed };
}

/** A path's length, and whether it closes; null where `parsePath` can't read it. */
export function measurePath(d: string): { length: number; closed: boolean } | null {
  const parsed = parsePath(d);
  if (!parsed) return null;
  return {
    length: parsed.segments.reduce((sum, segment) => sum + segment.length, 0),
    closed: parsed.closed,
  };
}

/**
 * A closed outline with sharp corners, such as a speech bubble's tail or a
 * person's flat base, dashed so a dash wraps each corner and the outline
 * meets there cleanly. Each stretch between corners gets its own whole number
 * of evenly spaced dashes, a CSS border's sides. The path is restarted in the
 * middle of a stretch, so no dash is split where it begins and ends. Null for
 * an outline with no sharp corner, or one `parsePath` can't read.
 */
export function cornerDash(
  d: string,
  dash: string,
): { d: string; dash: string; offset: number } | null {
  const parsed = parsePath(d);
  const parts = dash
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!parsed || !parsed.closed || parts.length !== 2 || parts.some((part) => !(part > 0))) {
    return null;
  }
  const [on, off] = parts;
  const { segments } = parsed;
  const count = segments.length;
  const corners = segments
    .map((_, i) => i)
    .filter((i) => isCorner(segments[(i + count - 1) % count], segments[i]));
  if (corners.length === 0) return null;

  // From the first corner on, in stretches that each end at the next corner.
  const ordered = [...segments.slice(corners[0]), ...segments.slice(0, corners[0])];
  const breaks = new Set(corners.map((i) => (i - corners[0] + count) % count));
  const stretches: number[] = [];
  ordered.forEach((segment, i) => {
    if (breaks.has(i)) stretches.push(0);
    stretches[stretches.length - 1] += segment.length;
  });

  // Each stretch: half a dash, then gaps and dashes, then half a dash, so the
  // halves on either side of a corner join into one dash across it.
  const intervals: number[] = [];
  let lastHalf = 0;
  stretches.forEach((length, i) => {
    const repeats = Math.max(1, Math.round(length / (on + off)));
    const scale = length / (repeats * (on + off));
    const half = (on * scale) / 2;
    if (i === 0) intervals.push(half);
    else intervals[intervals.length - 1] += half;
    for (let r = 1; r < repeats; r++) intervals.push(off * scale, on * scale);
    intervals.push(off * scale, half);
    lastHalf = half;
  });
  intervals.pop();
  intervals[0] += lastHalf;

  const [first, ...rest] = ordered;
  const [opening, closing] = splitSegment(first);
  const restart = [closing, ...rest, opening];
  return {
    d: `M${point(closing.from)}${restart.map(segmentPath).join("")}Z`,
    dash: intervals.map(round).join(" "),
    offset: round(lastHalf + opening.length),
  };
}

const CORNER_COS = Math.cos((10 * Math.PI) / 180);

function isCorner(before: Segment, after: Segment): boolean {
  const a = tangentAt(before, before.to);
  const b = tangentAt(after, after.from);
  return a.x * b.x + a.y * b.y < CORNER_COS;
}

function tangentAt(segment: Segment, at: Point): Point {
  if (segment.kind === "line") return unit(sub(segment.to, segment.from));
  const radius = sub(at, segment.center);
  const along = { x: -radius.y, y: radius.x };
  return unit(segment.sweep ? along : { x: -along.x, y: -along.y });
}

function splitSegment(segment: Segment): [Segment, Segment] {
  if (segment.kind === "line") {
    const middle = lerp(segment.from, segment.to);
    const half = segment.length / 2;
    return [
      { kind: "line", from: segment.from, to: middle, length: half },
      { kind: "line", from: middle, to: segment.to, length: half },
    ];
  }
  const { center, r, sweep } = segment;
  const start = Math.atan2(segment.from.y - center.y, segment.from.x - center.x);
  const turn = (segment.length / r) * (sweep ? 1 : -1);
  const angle = start + turn / 2;
  const middle = { x: center.x + r * Math.cos(angle), y: center.y + r * Math.sin(angle) };
  const half = segment.length / 2;
  return [
    { ...segment, to: middle, length: half, large: false },
    { ...segment, from: middle, length: half, large: false },
  ];
}

function segmentPath(segment: Segment): string {
  if (segment.kind === "line") return `L${point(segment.to)}`;
  const flags = `0 ${segment.large ? 1 : 0} ${segment.sweep ? 1 : 0}`;
  return `A${round(segment.r)} ${round(segment.r)} ${flags} ${point(segment.to)}`;
}

function arcCenter(from: Point, to: Point, r: number, large: boolean, sweep: boolean): Point {
  const half = { x: (from.x - to.x) / 2, y: (from.y - to.y) / 2 };
  const squared = half.x * half.x + half.y * half.y;
  const k = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (r * r - squared) / squared));
  return { x: k * half.y + (from.x + to.x) / 2, y: -k * half.x + (from.y + to.y) / 2 };
}

function point(at: Point): string {
  return `${round(at.x)} ${round(at.y)}`;
}

function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

function unit(v: Point): Point {
  const length = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / length, y: v.y / length };
}

function lerp(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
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

function arcLength(chord: number, r: number, large: boolean): number {
  const small = 2 * Math.asin(Math.min(1, chord / (2 * r)));
  return r * (large ? 2 * Math.PI - small : small);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
