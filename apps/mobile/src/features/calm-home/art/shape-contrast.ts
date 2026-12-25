import { contrast } from "../lib/scene";

/**
 * Every shape of a holiday drawing stands out from what lies behind it, in
 * both themes: the owner's "every element visible" (2026-12-11), held well
 * above the 1.1 / 1.2 floor for fills, since a drawing's details are small.
 */
export const SHAPE_BAR = 1.5;

/**
 * A shape that holds others up (a wall under its roof, the ground under a
 * figure, a branch under what hangs from it) clears this against what lies
 * behind it, or what it holds seems to float (owner, 2026-12-13). Depth that
 * holds nothing up, hills behind hills, keeps its soft look.
 */
export const SUPPORT_BAR = 1.3;

type Rgb = [number, number, number];
type Matrix = [number, number, number, number, number, number];
type Point = [number, number];
type Stop = { at: number; color: Rgb; opacity: number };
type Gradient =
  | { kind: "linear"; user: boolean; x1: number; y1: number; x2: number; y2: number; stops: Stop[] }
  | { kind: "radial"; user: boolean; cx: number; cy: number; r: number; stops: Stop[] };
type Paint = { color: Rgb; gradient: Gradient | null } | null;

/** One painted shape: where it sits, what it's filled and outlined with. */
type Drawn = {
  label: string;
  /** Pieces in one paint are one body: their borders are no edge. */
  body: string;
  rings: Point[][];
  /** The polyline a stroke follows, in device pixels. */
  line: Point[][];
  fill: Paint;
  stroke: Paint;
  strokeWidth: number;
  opacity: number;
  clip: Point[][] | null;
  /** Soft light, never an edge of its own. */
  glow: boolean;
  /** Holds other shapes up (`data-support`): a wall, the ground, a branch. */
  support: boolean;
  /** Where a figure stands (`data-stands`): whatever lies there holds it up. */
  feet?: Point;
  /** Ground under a figure: it holds it up only where it meets the sky. */
  ground?: boolean;
};

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const num = (tag: string, name: string, fallback = 0) => {
  const value = attr(tag, name);
  return value == null ? fallback : parseFloat(value);
};

function hexRgb(hex: string): Rgb | null {
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return [0, 2, 4].map((at) => parseInt(h.slice(at, at + 2), 16)) as Rgb;
}

const toHex = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

function parseTransform(value: string | undefined): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  if (!value) return m;
  for (const [, name, args] of value.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = args!
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (name === "translate") m = multiply(m, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (name === "scale") m = multiply(m, [a[0]!, 0, 0, a[1] ?? a[0]!, 0, 0]);
    else if (name === "rotate") {
      const r = ((a[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      m = multiply(m, [1, 0, 0, 1, cx, cy]);
      m = multiply(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]);
      m = multiply(m, [1, 0, 0, 1, -cx, -cy]);
    } else if (name === "matrix") m = multiply(m, a as Matrix);
  }
  return m;
}

const apply = (m: Matrix, [x, y]: Point): Point => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

function ellipseRing(cx: number, cy: number, rx: number, ry: number): Point[] {
  const steps = 20;
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * Math.PI * 2;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as Point;
  });
}

/** An SVG arc as points, by the endpoint-to-centre conversion in the SVG spec. */
function arcPoints(
  [x1, y1]: Point,
  rxIn: number,
  ryIn: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  [x2, y2]: Point,
): Point[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (!rx || !ry) return [[x2, y2]];
  const phi = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const scale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (scale > 1) {
    rx *= Math.sqrt(scale);
    ry *= Math.sqrt(scale);
  }
  const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let k = Math.sqrt(Math.max(0, num2 / den));
  if (large === sweep) k = -k;
  const cxp = (k * rx * y1p) / ry;
  const cyp = (-k * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angleOf = (ux: number, uy: number) => Math.atan2(uy, ux);
  const t1 = angleOf((x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = angleOf((-x1p - cxp) / rx, (-y1p - cyp) / ry) - t1;
  if (sweep && dt < 0) dt += Math.PI * 2;
  if (!sweep && dt > 0) dt -= Math.PI * 2;
  const steps = Math.max(2, Math.ceil(Math.abs(dt) / (Math.PI / 8)));
  return Array.from({ length: steps }, (_, i) => {
    const t = t1 + (dt * (i + 1)) / steps;
    const [ex, ey] = [rx * Math.cos(t), ry * Math.sin(t)];
    return [cx + cos * ex - sin * ey, cy + sin * ex + cos * ey] as Point;
  });
}

/** A path's subpaths as points. */
function pathRings(d: string): Point[][] {
  const rings: Point[][] = [];
  let ring: Point[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let command = "";
  const next = () => parseFloat(tokens[i++]!);
  const isNumber = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]!);
  const close = () => {
    if (ring.length > 1) rings.push(ring);
    ring = [];
  };
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) command = tokens[i++]!;
    const rel = command === command.toLowerCase();
    const base = (p: Point): Point => (rel ? [at[0] + p[0], at[1] + p[1]] : p);
    switch (command.toUpperCase()) {
      case "M": {
        close();
        at = base([next(), next()]);
        start = at;
        ring.push(at);
        command = rel ? "l" : "L";
        break;
      }
      case "L":
        at = base([next(), next()]);
        ring.push(at);
        break;
      case "H":
        at = [rel ? at[0] + next() : next(), at[1]];
        ring.push(at);
        break;
      case "V":
        at = [at[0], rel ? at[1] + next() : next()];
        ring.push(at);
        break;
      case "C": {
        const c1 = base([next(), next()]);
        const c2 = base([next(), next()]);
        const end = base([next(), next()]);
        for (let s = 1; s <= 8; s += 1) {
          const t = s / 8;
          const u = 1 - t;
          ring.push([
            u * u * u * at[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * end[0],
            u * u * u * at[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * end[1],
          ]);
        }
        at = end;
        break;
      }
      case "Q": {
        const c = base([next(), next()]);
        const end = base([next(), next()]);
        for (let s = 1; s <= 6; s += 1) {
          const t = s / 6;
          const u = 1 - t;
          ring.push([
            u * u * at[0] + 2 * u * t * c[0] + t * t * end[0],
            u * u * at[1] + 2 * u * t * c[1] + t * t * end[1],
          ]);
        }
        at = end;
        break;
      }
      case "A": {
        const [rx, ry, angle, large, sweep] = [next(), next(), next(), next(), next()];
        const end = base([next(), next()]);
        ring.push(...arcPoints(at, rx, ry, angle, large === 1, sweep === 1, end));
        at = end;
        break;
      }
      case "Z":
        at = start;
        close();
        if (isNumber()) i += 1;
        break;
      default:
        i += 1;
    }
  }
  close();
  return rings;
}

function shapeRings(name: string, tag: string): Point[][] {
  if (name === "rect") {
    const [x, y, w, h] = [num(tag, "x"), num(tag, "y"), num(tag, "width"), num(tag, "height")];
    return [
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
    ];
  }
  if (name === "circle") {
    const r = num(tag, "r");
    return [ellipseRing(num(tag, "cx"), num(tag, "cy"), r, r)];
  }
  if (name === "ellipse") {
    return [ellipseRing(num(tag, "cx"), num(tag, "cy"), num(tag, "rx"), num(tag, "ry"))];
  }
  if (name === "path") return pathRings(attr(tag, "d") ?? "");
  return [];
}

function gradientsOf(svg: string): Map<string, Gradient> {
  const gradients = new Map<string, Gradient>();
  for (const [, kind, head, body] of svg.matchAll(
    /<(linearGradient|radialGradient)([^>]*)>([\s\S]*?)<\/\1>/g,
  )) {
    const id = attr(head!, "id");
    if (!id) continue;
    const stops = [...body!.matchAll(/<stop([^>]*)\/?>/g)].flatMap(([, stop]) => {
      const color = hexRgb(attr(stop!, "stop-color") ?? "");
      if (!color) return [];
      const offset = attr(stop!, "offset") ?? "0";
      return [
        {
          at: offset.endsWith("%") ? parseFloat(offset) / 100 : parseFloat(offset),
          color,
          opacity: num(stop!, "stop-opacity", 1),
        },
      ];
    });
    if (stops.length === 0) continue;
    const user = attr(head!, "gradientUnits") === "userSpaceOnUse";
    const pct = (name: string, fallback: number) => {
      const value = attr(head!, name);
      if (value == null) return fallback;
      return value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
    };
    gradients.set(
      id,
      kind === "linearGradient"
        ? {
            kind: "linear",
            user,
            x1: pct("x1", 0),
            y1: pct("y1", 0),
            x2: pct("x2", 1),
            y2: pct("y2", 0),
            stops,
          }
        : { kind: "radial", user, cx: pct("cx", 0.5), cy: pct("cy", 0.5), r: pct("r", 0.5), stops },
    );
  }
  return gradients;
}

function paintOf(value: string | undefined, gradients: Map<string, Gradient>): Paint {
  if (!value || value === "none") return null;
  const url = value.match(/^url\(#([^)]+)\)$/);
  if (url) {
    const gradient = gradients.get(url[1]!);
    return gradient ? { color: gradient.stops[0]!.color, gradient } : null;
  }
  const color = hexRgb(value);
  return color ? { color, gradient: null } : null;
}

/** The painted shapes of a drawing in paint order, in device pixels at `scale`. */
function drawnShapes(svg: string, scale: number): Drawn[] {
  const gradients = gradientsOf(svg);
  const clips = new Map<string, Point[][]>();
  const shapes: Drawn[] = [];
  const view: Matrix = [scale, 0, 0, scale, 0, 0];
  type Frame = { m: Matrix; opacity: number; clip: string | null; glow: boolean; support: boolean };
  const stack: Frame[] = [{ m: view, opacity: 1, clip: null, glow: false, support: false }];
  let inDefs = 0;
  let clipId: string | null = null;
  for (const [tag, close, name, , selfClose] of svg.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (name === "linearGradient" || name === "radialGradient" || name === "defs") {
      inDefs += close ? -1 : selfClose ? 0 : 1;
      continue;
    }
    if (name === "clipPath") {
      clipId = close ? null : (attr(tag, "id") ?? null);
      if (clipId) clips.set(clipId, []);
      continue;
    }
    if (close) {
      if (name === "g") stack.pop();
      continue;
    }
    if (inDefs > 0 || name === "stop" || name === "svg") continue;
    const parent = stack[stack.length - 1]!;
    const m = multiply(parent.m, parseTransform(attr(tag, "transform")));
    const opacity = parent.opacity * num(tag, "opacity", 1);
    const clipRef = attr(tag, "clip-path")?.match(/url\(#([^)]+)\)/)?.[1] ?? parent.clip;
    const glow = parent.glow || /\bglow\b/.test(attr(tag, "class") ?? "");
    const support = parent.support || attr(tag, "data-support") != null;
    if (name === "g") {
      if (!selfClose) stack.push({ m, opacity, clip: clipRef, glow, support });
      continue;
    }
    if (attr(tag, "data-stands") != null) {
      shapes.push({
        label: "feet",
        body: "",
        rings: [],
        line: [],
        fill: null,
        stroke: null,
        strokeWidth: 0,
        opacity: 0,
        clip: null,
        glow: true,
        support: false,
        feet: apply(m, [num(tag, "x"), num(tag, "y")]),
      });
      continue;
    }
    const rings = shapeRings(name!, tag).map((ring) => ring.map((p) => apply(m, p)));
    if (rings.length === 0) continue;
    if (clipId) {
      clips.get(clipId)!.push(...rings);
      continue;
    }
    shapes.push({
      label: tag.slice(0, 140),
      body: `${attr(tag, "fill") ?? "#000000"}|${attr(tag, "stroke") ?? ""}|${num(tag, "opacity", 1) * opacity}`,
      rings,
      line: rings,
      fill: paintOf(attr(tag, "fill") ?? "#000000", gradients),
      stroke: paintOf(attr(tag, "stroke"), gradients),
      strokeWidth: num(tag, "stroke-width", 1) * Math.hypot(m[0], m[1]),
      opacity,
      clip: clipRef ? (clips.get(clipRef) ?? null) : null,
      glow,
      support,
    });
  }
  return shapes;
}

/**
 * The box every painted shape of a drawing reaches, strokes included, in the
 * drawing's own units; null for a drawing with nothing painted.
 */
export function drawingBounds(
  svg: string,
): { x: number; y: number; width: number; height: number } | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const shape of drawnShapes(svg, 1)) {
    const pad = shape.stroke ? shape.strokeWidth / 2 : 0;
    for (const ring of shape.rings) {
      for (const [x, y] of ring) {
        x0 = Math.min(x0, x - pad);
        y0 = Math.min(y0, y - pad);
        x1 = Math.max(x1, x + pad);
        y1 = Math.max(y1, y + pad);
      }
    }
  }
  return x1 < x0 ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Pixels whose centres lie inside `rings` (nonzero winding), as row spans. */
function cover(
  rings: Point[][],
  width: number,
  height: number,
  mark: (i: number) => void,
  fromRow = 0,
) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const [, y] of ring) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const top = Math.max(fromRow, Math.ceil(minY - 0.5));
  const bottom = Math.min(height - 1, Math.floor(maxY - 0.5));
  for (let row = top; row <= bottom; row += 1) {
    const y = row + 0.5;
    const hits: { x: number; dir: number }[] = [];
    for (const ring of rings) {
      for (let k = 0; k < ring.length; k += 1) {
        const [x1, y1] = ring[k]!;
        const [x2, y2] = ring[(k + 1) % ring.length]!;
        if (y1 <= y !== y2 <= y) {
          hits.push({ x: x1 + ((y - y1) / (y2 - y1)) * (x2 - x1), dir: y2 > y1 ? 1 : -1 });
        }
      }
    }
    hits.sort((a, b) => a.x - b.x);
    let winding = 0;
    for (let h = 0; h < hits.length - 1; h += 1) {
      winding += hits[h]!.dir;
      if (winding === 0) continue;
      const from = Math.max(0, Math.ceil(hits[h]!.x - 0.5));
      const to = Math.min(width - 1, Math.floor(hits[h + 1]!.x - 0.5));
      for (let col = from; col <= to; col += 1) mark(row * width + col);
    }
  }
}

/** A stroke as one quad per segment, `width` wide. */
function strokeRings(lines: Point[][], width: number, closed: boolean): Point[][] {
  const half = width / 2;
  const quads: Point[][] = [];
  for (const line of lines) {
    const count = closed ? line.length : line.length - 1;
    for (let k = 0; k < count; k += 1) {
      const [x1, y1] = line[k]!;
      const [x2, y2] = line[(k + 1) % line.length]!;
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const [nx, ny] = [(-(y2 - y1) / length) * half, ((x2 - x1) / length) * half];
      const [ex, ey] = [((x2 - x1) / length) * half, ((y2 - y1) / length) * half];
      quads.push([
        [x1 + nx - ex, y1 + ny - ey],
        [x2 + nx + ex, y2 + ny + ey],
        [x2 - nx + ex, y2 - ny + ey],
        [x1 - nx - ex, y1 - ny - ey],
      ]);
    }
  }
  return quads;
}

function colorAt(paint: NonNullable<Paint>, x: number, y: number, box: number[]): [Rgb, number] {
  const g = paint.gradient;
  if (!g) return [paint.color, 1];
  const [bx, by, bw, bh] = box as [number, number, number, number];
  let t: number;
  if (g.kind === "linear") {
    const [x1, y1, x2, y2] = g.user
      ? [g.x1, g.y1, g.x2, g.y2]
      : [bx + g.x1 * bw, by + g.y1 * bh, bx + g.x2 * bw, by + g.y2 * bh];
    const [dx, dy] = [x2 - x1, y2 - y1];
    t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1);
  } else {
    const [cx, cy, rx, ry] = g.user
      ? [g.cx, g.cy, g.r, g.r]
      : [bx + g.cx * bw, by + g.cy * bh, g.r * bw, g.r * bh];
    t = Math.hypot((x - cx) / (rx || 1), (y - cy) / (ry || 1));
  }
  t = Math.max(0, Math.min(1, t));
  const stops = g.stops;
  if (t <= stops[0]!.at) return [stops[0]!.color, stops[0]!.opacity];
  for (let s = 1; s < stops.length; s += 1) {
    const [a, b] = [stops[s - 1]!, stops[s]!];
    if (t <= b.at) {
      const f = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
      return [
        a.color.map((v, c) => v + (b.color[c]! - v) * f) as Rgb,
        a.opacity + (b.opacity - a.opacity) * f,
      ];
    }
  }
  const last = stops[stops.length - 1]!;
  return [last.color, last.opacity];
}

/** A low edge: a shape that doesn't stand out from what lies behind it. */
export type LowEdge = {
  shape: string;
  behind: string;
  ratio: number;
  pixels: number;
  /** Whether both are solid bodies, not a glaze of light or shade. */
  solid: boolean;
  /** Pixels of other solid bodies painted on this one: what it holds up. */
  carries: number;
  /** The shape is marked as holding others up. */
  support: boolean;
};

export type EdgeOptions = {
  /** Pixels per drawing unit. */
  scale?: number;
  width?: number;
  height?: number;
  /** Laid over the finished picture, as the dark theme dims it: color, opacity, from y 0 to `to` (a fraction), fading. */
  overlays?: ReadonlyArray<{ color: string; opacity: number; to?: number }>;
  /** Fewer boundary pixels against one shape than this is a detail too small to judge. */
  minPixels?: number;
  /** Paint only from this row down, for what lies at the foot. */
  fromRow?: number;
};

/** Paints a drawing as the phone does, keeping what each pixel shows and which shape put it there. */
function paintPicture(svg: string, options: EdgeOptions) {
  const scale = options.scale ?? 0.5;
  const width = Math.round((options.width ?? 390) * scale);
  const height = Math.round((options.height ?? 844) * scale);
  const size = width * height;
  const fromRow = Math.min(Math.max(options.fromRow ?? 0, 0), height - 1);
  const color = new Float32Array(size * 3);
  // How much of each pixel the drawing covers: under the rest, the page shows.
  const alpha = new Float32Array(size);
  const owner = new Int32Array(size).fill(-1);
  const shapes = drawnShapes(svg, scale);
  const carried = new Int32Array(shapes.length);
  const rim = new Uint8Array(size);
  // What each shape was painted over: what lies behind it, not what merely sits beside it.
  const over = shapes.map(() => new Set<number>());
  const clipMask = new Uint8Array(size);
  const mask = new Uint8Array(size);

  shapes.forEach((shape, index) => {
    if (shape.feet) {
      // The ground is what lies a little under the feet, before the figure is drawn.
      const col = Math.min(width - 1, Math.max(0, Math.floor(shape.feet[0])));
      for (let dy = 1; dy <= 6; dy += 1) {
        const row = Math.min(height - 1, Math.floor(shape.feet[1]) + dy);
        const under = owner[row * width + col]!;
        if (under >= 0) {
          if (!shapes[under]!.support) shapes[under]!.ground = true;
          shapes[under]!.support = true;
          break;
        }
      }
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of shape.rings) {
      for (const [x, y] of ring) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    const box = [minX, minY, maxX - minX, maxY - minY];
    if (shape.clip) {
      clipMask.fill(0);
      cover(shape.clip, width, height, (i) => (clipMask[i] = 1), fromRow);
    }
    const paint = (rings: Point[][], fill: NonNullable<Paint>, isRim: boolean) => {
      const touched: number[] = [];
      cover(
        rings,
        width,
        height,
        (i) => {
          if (mask[i] || (shape.clip && !clipMask[i])) return;
          mask[i] = 1;
          touched.push(i);
        },
        fromRow,
      );
      for (const i of touched) {
        mask[i] = 0;
        const [c, stopOpacity] = colorAt(fill, (i % width) + 0.5, Math.floor(i / width) + 0.5, box);
        const a = shape.opacity * stopOpacity;
        if (a <= 0) continue;
        for (let k = 0; k < 3; k += 1) {
          color[i * 3 + k] = color[i * 3 + k]! * (1 - a) + c[k]! * a;
        }
        alpha[i] = alpha[i]! + (1 - alpha[i]!) * Math.min(a, 1);
        if (shape.glow || a < 0.25) continue;
        const under = owner[i]!;
        if (under >= 0 && under !== index) over[index]!.add(under);
        if (a >= 0.9 && under >= 0 && shapes[under]!.body !== shape.body) carried[under] += 1;
        owner[i] = index;
        rim[i] = isRim ? 1 : 0;
      }
    };
    if (shape.fill) paint(shape.rings, shape.fill, false);
    if (shape.stroke && shape.strokeWidth > 0) {
      // A line keeps at least a pixel at a reduced scale, as it does on the phone.
      const lineWidth = Math.max(shape.strokeWidth, 1.25);
      paint(strokeRings(shape.line, lineWidth, Boolean(shape.fill)), shape.stroke, true);
    }
  });

  for (const overlay of options.overlays ?? []) {
    const c = hexRgb(overlay.color)!;
    for (let row = fromRow; row < height; row += 1) {
      const fade = overlay.to == null ? 1 : Math.max(0, 1 - row / (overlay.to * height));
      const a = overlay.opacity * fade;
      for (let col = 0; col < width; col += 1) {
        const i = (row * width + col) * 3;
        for (let k = 0; k < 3; k += 1) color[i + k] = color[i + k]! * (1 - a) + c[k]! * a;
      }
    }
  }

  return { width, height, size, color, alpha, owner, shapes, carried, rim, over };
}

/**
 * The rows, in the drawing's units, from `from` to its foot where some of the
 * width lets the page show through. The calm page stretches its picture from
 * there to the foot of the screen, so any row listed is a gap under the pill.
 */
export function seeThroughRows(svg: string, from: number, scale = 0.25): number[] {
  const { width, height, alpha } = paintPicture(svg, { scale, fromRow: Math.floor(from * scale) });
  const rows: number[] = [];
  for (let row = Math.floor(from * scale); row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (alpha[row * width + col]! < 0.99) {
        rows.push(Math.round(row / scale));
        break;
      }
    }
  }
  return rows;
}

/**
 * The colors along a drawing's last row, left to right, at `scale` pixels per
 * unit: what the calm page stretches under its foot. Paints that row alone,
 * so the phone can afford it.
 */
export function bottomRow(svg: string, scale = 0.25): string[] {
  const { width, height, color } = paintPicture(svg, { scale, fromRow: Infinity });
  const row = (height - 1) * width;
  return Array.from({ length: width }, (_, col) =>
    toHex([color[(row + col) * 3]!, color[(row + col) * 3 + 1]!, color[(row + col) * 3 + 2]!]),
  );
}

/**
 * Paints a drawing and returns each shape's edge, against each shape it lies
 * on, that reads under `bar`: the median contrast along that border. A
 * shape's rim (its stroke) is its edge when it has one.
 */
export function lowEdges(svg: string, bar: number, options: EdgeOptions = {}): LowEdge[] {
  const { width, size, color, owner, shapes, carried, rim, over } = paintPicture(svg, options);
  // Along each shape's border with a shape painted before it, how the two read.
  const borders = new Map<string, number[]>();
  const hex = (i: number) => toHex([color[i * 3]!, color[i * 3 + 1]!, color[i * 3 + 2]!]);
  for (let i = 0; i < size; i += 1) {
    const front = owner[i]!;
    if (front < 0) continue;
    const col = i % width;
    for (const j of [
      col + 1 < width ? i + 1 : -1,
      i + width < size ? i + width : -1,
      col > 0 ? i - 1 : -1,
      i - width,
    ]) {
      if (j < 0) continue;
      const back = owner[j]!;
      if (back === front || back > front) continue;
      if (back >= 0 && !over[front]!.has(back)) continue;
      if (back >= 0 && shapes[back]!.body === shapes[front]!.body) continue;
      // Land meets land behind it without floating; only where it meets the sky.
      if (shapes[front]!.ground && back !== 0) continue;
      // A view cut by its window meets the room at the frame, which is no edge of its own.
      if (shapes[front]!.clip && back >= 0 && shapes[back]!.clip !== shapes[front]!.clip) continue;
      const key = `${front}|${back}`;
      const ratios = borders.get(key) ?? [];
      // Where two rims meet, the line they draw reads against the body beyond them.
      let beyond = j;
      for (let step = 0; step < 4 && rim[i] && rim[beyond] && owner[beyond] === back; step += 1) {
        const next = beyond + (j - i);
        if (next < 0 || next >= size || owner[next] !== back) break;
        beyond = next;
      }
      if (rim[i] && rim[beyond]) continue;
      // A rim that sinks into what's behind still leaves the fill inside it to read.
      let inside = i;
      for (let step = 0; step < 4 && rim[inside]; step += 1) {
        const next = inside - (j - i);
        if (next < 0 || next >= size || owner[next] !== front) break;
        inside = next;
      }
      ratios.push(Math.max(contrast(hex(i), hex(beyond)), contrast(hex(inside), hex(beyond))));
      borders.set(key, ratios);
    }
  }
  const low: LowEdge[] = [];
  const minPixels = options.minPixels ?? 4;
  for (const [key, ratios] of borders) {
    if (ratios.length < minPixels) continue;
    ratios.sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)]!;
    if (median >= bar) continue;
    const [front, back] = key.split("|").map(Number) as [number, number];
    const isSolid = (shape: Drawn | undefined) =>
      !shape ||
      (shape.opacity >= 0.9 &&
        !shape.glow &&
        !shape.fill?.gradient?.stops.some((s) => s.opacity < 0.9));
    low.push({
      solid: isSolid(shapes[front]) && isSolid(shapes[back]),
      carries: carried[front]!,
      support: shapes[front]!.support,
      shape: shapes[front]!.label,
      behind: back < 0 ? "nothing" : shapes[back]!.label,
      ratio: Math.round(median * 100) / 100,
      pixels: ratios.length,
    });
  }
  return low.sort((a, b) => a.ratio - b.ratio);
}

/**
 * No shape is ringed (owner, 2026-12-13): a snowman, a wall or a branch
 * stands out by its fill alone, so a stroke only ever draws an open line.
 * Fill and stroke follow SVG inheritance, so a stroked group of lines with
 * fill="none" stays allowed. What flies over a holiday's scene (`data-flying`)
 * keeps the edge that lets it read on every sky, and a stroke in the fill's own
 * color only rounds the shape.
 */
export function ringedShapes(svg: string): string[] {
  const found: string[] = [];
  const stack: Ink[] = [{ fill: "black", stroke: "none", flying: false }];
  for (const [tag, close, name] of svg.matchAll(/<(\/?)([a-zA-Z]+)\b[^>]*>/g)) {
    const top = stack[stack.length - 1];
    if (name === "g") {
      if (close) stack.pop();
      else if (!tag.endsWith("/>")) stack.push(inkOf(tag, top));
      continue;
    }
    if (close || !/^(path|rect|circle|ellipse|polygon)$/.test(name)) continue;
    const { fill, stroke, flying } = inkOf(tag, top);
    if (!flying && stroke !== "none" && fill !== "none" && stroke !== fill)
      found.push(tag.slice(0, 100));
  }
  return found;
}

type Ink = { fill: string; stroke: string; flying: boolean };

function inkOf(tag: string, from: Ink): Ink {
  return {
    flying: from.flying || tag.includes("data-flying"),
    fill: /\bfill="([^"]*)"/.exec(tag)?.[1] ?? from.fill,
    stroke: /\bstroke="([^"]*)"/.exec(tag)?.[1] ?? from.stroke,
  };
}
