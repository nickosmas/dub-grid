/**
 * Draws the four backgrounds behind the DubGrid team's sign-in pages into
 * public/team-sign-in, one file for each theme and for wide and narrow screens.
 * Run `npm run team:backdrops` after changing a drawing or a color here.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TEAM_BACKDROPS, type TeamBackdrop } from "../src/components/auth/team-backdrop";

type Theme = "light" | "dark";
type Size = "wide" | "narrow";
type Stop = readonly [offset: number, opacity: number];

interface Ink {
  line: string;
  strong: string;
  faint: number;
  mid: number;
  high: number;
  fill: number;
}

/** The narrow drawing ends where the logo does, so it sits above every form. */
const FRAME: Record<Size, { w: number; h: number }> = {
  wide: { w: 1600, h: 1000 },
  narrow: { w: 480, h: 640 },
};

const INK: Record<Theme, Ink> = {
  light: { line: "#2563eb", strong: "#1d4ed8", faint: 0.16, mid: 0.34, high: 0.66, fill: 0.15 },
  dark: { line: "#6b9bff", strong: "#9cc0ff", faint: 0.24, mid: 0.46, high: 0.8, fill: 0.24 },
};

/** Must match the grounds in app-ui.css. */
export const GROUND: Record<TeamBackdrop, Record<Theme, string>> = {
  schedule: { light: "#f6f8fd", dark: "#050b18" },
  network: { light: "#f6f8fd", dark: "#050b18" },
  instruments: { light: "#f5f8fd", dark: "#040a16" },
  panels: { light: "#eef3fd", dark: "#060d1f" },
};

const BLUE: Record<Theme, string> = { light: "#2563eb", dark: "#3b82f6" };

/** The same picture every run. */
const seeded = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
};
const n = (value: number) => +value.toFixed(1);
const o = (value: number) => +Math.min(1, value).toFixed(2);

/** The schedule: rows of cells with runs of work placed on them. */
function schedule(w: number, h: number, theme: Theme): string {
  const ink = INK[theme];
  const next = seeded(77);
  const cell = 44;
  const x0 = (w / 2) % cell;
  let lines = "";
  for (let x = x0; x <= w; x += cell) lines += `M${n(x)} 0V${h}`;
  for (let y = 0; y <= h; y += cell) lines += `M0 ${y + 0.5}H${w}`;
  let marks = "";
  for (let x = x0; x <= w; x += cell * 4)
    for (let y = 0; y <= h; y += cell * 4)
      marks += `M${n(x - 5)} ${y + 0.5}h10M${n(x)} ${y - 4.5}v10`;
  let runs = "";
  for (let y = 0; y < h; y += cell) {
    for (let x = x0 - cell; x < w;) {
      const days = 1 + Math.floor(next() * 4);
      if (next() < 0.42) {
        const weight = next();
        const opacity = weight > 0.86 ? ink.high : weight > 0.5 ? ink.mid * 0.8 : ink.fill;
        runs += `<rect x="${n(x + 5)}" y="${y + 5.5}" width="${days * cell - 10}" height="${cell - 10}" rx="7" fill="${BLUE[theme]}" fill-opacity="${o(opacity)}"/>`;
      }
      x += days * cell;
    }
  }
  return `<path d="${lines}" stroke="${ink.line}" stroke-opacity="${ink.faint}" fill="none"/>${runs}<path d="${marks}" stroke="${ink.strong}" stroke-opacity="${ink.high}" stroke-width="1.5" fill="none"/>`;
}

/** One point of control, with a line out to every organization. */
function network(w: number, h: number, theme: Theme): string {
  const ink = INK[theme];
  const next = seeded(41);
  const blue = BLUE[theme];
  const wires: string[] = [];
  const nodes: string[] = [];

  const node = (x: number, y: number, large: boolean, live: boolean) => {
    const half = large ? 15 : 8;
    const inside = large
      ? `<path d="M${n(x - 7)} ${n(y - 4)}h14M${n(x - 7)} ${n(y)}h9M${n(x - 7)} ${n(y + 4)}h12" stroke="${blue}" stroke-opacity="${ink.high}" stroke-width="2" stroke-linecap="round"/>`
      : `<circle cx="${n(x)}" cy="${n(y)}" r="3" fill="${blue}" fill-opacity="${live ? 1 : ink.mid}"/>`;
    nodes.push(
      `<rect x="${n(x - half)}" y="${n(y - half)}" width="${half * 2}" height="${half * 2}" rx="${large ? 7 : 4}" fill="${GROUND.network[theme]}" stroke="${ink.line}" stroke-opacity="${o(ink.high * 1.35)}" stroke-width="1.75"/>${inside}`,
    );
  };
  // Straight, one 45 degree run, straight again.
  const wire = (x1: number, y1: number, x2: number, y2: number, bold: boolean) => {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const side = Math.sign(x2 - x1);
    const before = Math.max(0, dx - dy) * (0.25 + next() * 0.5);
    const path =
      dy > dx
        ? `M${n(x1)} ${n(y1)}V${n(y2 - Math.sign(y2 - y1) * dx)}L${n(x2)} ${n(y2)}`
        : `M${n(x1)} ${n(y1)}H${n(x1 + side * before)}L${n(x1 + side * (before + dy))} ${n(y2)}H${n(x2)}`;
    wires.push(
      `<path d="${path}" fill="none" stroke="${blue}" stroke-opacity="${o(bold ? ink.high * 1.25 : ink.mid * 1.35)}" stroke-width="${bold ? 2.75 : 1.5}" stroke-linejoin="round"/>`,
    );
  };

  const lines = 11;
  const spread = h * 0.92;
  const reach = (w / 2) * 0.86;
  for (const side of [-1, 1]) {
    for (let i = 0; i < lines; i++) {
      const t = i / (lines - 1) - 0.5;
      const y = h / 2 + t * spread;
      const x = w / 2 + side * reach * (0.62 + ((i * 7) % 5) * 0.085);
      const bold = i % 3 === 1;
      const large = i % 2 === 0;
      wire(w / 2, h / 2 + t * 286, x, y, bold);
      node(x, y, large, bold);
      if (!large) continue;
      for (const way of [-1, 1]) {
        const branchX = x + side * reach * 0.26;
        const branchY = y + way * (spread / lines) * 0.3;
        wire(x + side * 15, y, branchX, branchY, false);
        node(branchX, branchY, false, next() > 0.4);
      }
    }
  }
  const dots = `<defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="1.1" fill="${ink.line}" fill-opacity="${o(ink.faint * 2.4)}"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#dots)"/>`;
  return dots + wires.join("") + nodes.join("");
}

/** A control room's gauges: scales, arcs and readings around one point. */
function instruments(w: number, h: number, theme: Theme): string {
  const ink = INK[theme];
  const next = seeded(23);
  const narrow = w < 700;
  const cx = w / 2;
  const cy = narrow ? h * 0.72 : h / 2;
  const step = narrow ? 48 : 74;
  const outer = Math.hypot(w, h) / (narrow ? 1.3 : 2);
  const at = (angle: number, radius: number) =>
    [n(cx + Math.cos(angle) * radius), n(cy + Math.sin(angle) * radius)] as const;
  const out: string[] = [];
  const arc = (from: number, to: number, radius: number, opacity: number, width: number) =>
    out.push(
      `<path d="M${at(from, radius).join(" ")}A${n(radius)} ${n(radius)} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(to, radius).join(" ")}" fill="none" stroke="${BLUE[theme]}" stroke-opacity="${o(opacity)}" stroke-width="${n(width)}"/>`,
    );

  let ring = 0;
  for (let radius = narrow ? 130 : 300; radius < outer; radius += step, ring++) {
    out.push(
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${radius}" fill="none" stroke="${ink.line}" stroke-opacity="${o(ink.faint * 1.2)}"/>`,
    );
    if (ring % 2 === 0) {
      let short = "";
      let long = "";
      const ticks = Math.round((radius * Math.PI * 2) / 9);
      for (let i = 0; i < ticks; i++) {
        const angle = (i / ticks) * Math.PI * 2;
        const major = i % 10 === 0;
        const tick = `M${at(angle, radius).join(" ")}L${at(angle, radius + (major ? 14 : 7)).join(" ")}`;
        if (major) long += tick;
        else short += tick;
      }
      out.push(
        `<path d="${short}" stroke="${ink.line}" stroke-opacity="${o(ink.mid * 0.8)}"/><path d="${long}" stroke="${ink.strong}" stroke-opacity="${ink.high}" stroke-width="1.5"/>`,
      );
    }
    const wide = next() * Math.PI * 2;
    arc(wide, wide + 0.5 + next() * 1.1, radius + step / 2, ink.mid * 0.75, step * 0.3);
    const thin = wide + 2.2 + next() * 1.5;
    arc(thin, thin + 0.25 + next() * 0.5, radius + step / 2, ink.high, 4);
    for (let i = 0; i < 2; i++) {
      const [x, y] = at(next() * Math.PI * 2, radius);
      out.push(
        `<circle cx="${x}" cy="${y}" r="9" fill="${BLUE[theme]}" fill-opacity="${ink.fill}"/><circle cx="${x}" cy="${y}" r="3.5" fill="${BLUE[theme]}"/>`,
      );
    }
  }
  return out.join("");
}

const PANEL_COLORS: Record<Theme, { top: string[]; left: string[]; right: string[] }> = {
  light: {
    top: ["#e3ebfc", "#d2e0fc", "#aac5fa", "#2563eb"],
    left: ["#d3dffa", "#bdd1fa", "#8fb1f6", "#1d4ed8"],
    right: ["#c6d6f8", "#adc6f8", "#7ba3f3", "#1e40af"],
  },
  dark: {
    top: ["#0d1a38", "#122550", "#1a3a80", "#2563eb"],
    left: ["#091329", "#0d1c3d", "#132c63", "#1a4fc4"],
    right: ["#070f20", "#0a1630", "#0f234f", "#163f9d"],
  },
};

/** The logo's leaning cards, repeated as a floor of live panels. */
function panels(w: number, h: number, theme: Theme): string {
  const next = seeded(9);
  const { top, left, right } = PANEL_COLORS[theme];
  const size = 58;
  const dx = size * 0.866;
  const dy = size / 2;
  const a = dx - 2.2;
  const b = dy - 1.3;
  const out: string[] = [];
  for (let row = -2; row * dy < h + size * 3; row++) {
    for (let col = -1; col * dx * 2 < w + dx * 2; col++) {
      const x = col * dx * 2 + (row % 2 ? dx : 0);
      const pick = next();
      const level = pick > 0.965 ? 3 : pick > 0.86 ? 2 : pick > 0.5 ? 1 : 0;
      const lift = [4, 12, 26, 44][level] * (0.8 + next() * 0.5);
      const y = row * dy - lift;
      out.push(
        `<path d="M${n(x - a)} ${n(y)}L${n(x)} ${n(y + b)}V${n(y + b + lift)}L${n(x - a)} ${n(y + lift)}Z" fill="${left[level]}"/>`,
        `<path d="M${n(x + a)} ${n(y)}L${n(x)} ${n(y + b)}V${n(y + b + lift)}L${n(x + a)} ${n(y + lift)}Z" fill="${right[level]}"/>`,
        `<path d="M${n(x)} ${n(y - b)}L${n(x + a)} ${n(y)}L${n(x)} ${n(y + b)}L${n(x - a)} ${n(y)}Z" fill="${top[level]}"/>`,
      );
      if (level !== 2 && !(level === 1 && next() > 0.8)) continue;
      const ink = level === 2 ? (theme === "dark" ? "#7db4ff" : "#ffffff") : BLUE[theme];
      let words = "";
      [0.75, 0.45, 0.6].forEach((length, i) => {
        const u = -0.4 + i * 0.32;
        words += `M${n(x + (u - 0.36) * a * 0.9)} ${n(y + (u + 0.36) * b * 0.9)}l${n(a * length * 0.8)} ${n(-b * length * 0.8)}`;
      });
      out.push(
        `<path d="${words}" stroke="${ink}" stroke-opacity=".85" stroke-width="2.4" stroke-linecap="round"/>`,
      );
    }
  }
  return out.join("");
}

const DRAW: Record<TeamBackdrop, (w: number, h: number, theme: Theme) => string> = {
  schedule,
  network,
  instruments,
  panels,
};

/** Both keep the middle clear, where the words stand on plain ground. */
const CLEAR: Record<Size, readonly Stop[]> = {
  wide: [
    [0.34, 0],
    [0.3, 0.05],
    [0.26, 0.2],
    [0.215, 0.5],
    [0.17, 0.8],
    [0.12, 0.96],
    [0.06, 1],
  ],
  narrow: [
    [0.31, 0],
    [0.26, 0.14],
    [0.2, 0.5],
    [0.13, 0.86],
    [0.06, 1],
  ],
};
/** The narrow drawing also thins toward its foot, where the logo is. */
const FOOT: readonly Stop[] = [
  [0, 1],
  [0.6, 1],
  [0.7, 0.86],
  [0.8, 0.5],
  [0.9, 0.14],
  [1, 0],
];

const stops = (list: readonly Stop[]) =>
  list
    .map(
      ([at, opacity]) =>
        `<stop offset="${+at.toFixed(3)}" stop-color="#fff" stop-opacity="${opacity}"/>`,
    )
    .join("");

export function drawBackdrop(kind: TeamBackdrop, theme: Theme, size: Size): string {
  const { w, h } = FRAME[size];
  const across: Stop[] = [
    ...[...CLEAR[size]].reverse(),
    ...CLEAR[size].map(([at, opacity]): Stop => [1 - at, opacity]),
  ];
  const mask = (id: string, fill: string) =>
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="url(#${fill})"/></mask>`;
  const sides = `<linearGradient id="across">${stops(across)}</linearGradient>${mask("sides", "across")}`;
  const foot = `<linearGradient id="down" x1="0" y1="0" x2="0" y2="1">${stops(FOOT)}</linearGradient>${mask("above", "down")}`;
  const narrow = size === "narrow";
  const art = `<g mask="url(#sides)">${DRAW[kind](w, h, theme)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${sides}${narrow ? foot : ""}</defs>${narrow ? `<g mask="url(#above)">${art}</g>` : art}</svg>\n`;
}

export const BACKDROP_FILES = TEAM_BACKDROPS.flatMap((kind) =>
  (["light", "dark"] as const).flatMap((theme) =>
    (["wide", "narrow"] as const).map((size) => ({
      name: `${kind}-${theme}-${size}.svg`,
      draw: () => drawBackdrop(kind, theme, size),
    })),
  ),
);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = join(dirname(fileURLToPath(import.meta.url)), "../public/team-sign-in");
  mkdirSync(folder, { recursive: true });
  for (const file of BACKDROP_FILES) writeFileSync(join(folder, file.name), file.draw());
}
