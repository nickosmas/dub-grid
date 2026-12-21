import type { HolidayArt, HolidayId } from "@dubgrid/domain";
import { FULL, moonLit, moonPath, moonShows } from "../../calm-home/art/moon";

// Every drawing is drawn in the calm picture's 390 x 844 frame. Home's keep to
// `HOME_ART_BOX` (x 226-394, y 140-340), and Home shows each cut to its own
// edges (`HOME_ART_CROPS`), as large as the space beside the week allows. The calm page's keep to the
// open sky between the sentence (which ends at y 338) and the land (from about
// y 470).
//
// `holiday-art.test.ts` holds every shape to a visibility bar against what
// lies behind it: the holiday's own colors on Home, every sky at every hour in
// both themes on the calm page. A detail drawn on another shape says so with
// `data-on` (an egg's band on the egg), and a soft halo is `class="glow"`,
// which lights its shape and isn't measured itself.

const n = (v: number) => Number(v.toFixed(1));
const glow = (x: number, y: number, r: number, f: string, o = 0.22) =>
  `<circle class="glow" cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}" opacity="${o}"/>`;
const at = (x: number, y: number, s: number, inner: string, r = 0) =>
  `<g transform="translate(${n(x)} ${n(y)})${r ? ` rotate(${r})` : ""} scale(${s})">${inner}</g>`;
const on = (ground: string, inner: string) => `<g data-on="${ground}">${inner}</g>`;
/** Shapes that read as one: visible where any of them clears the bar. */
const either = (inner: string) => `<g data-either="1">${inner}</g>`;
/** A cord or wire: one color, or a dark one over a light one for any sky. */
type Cord = string | readonly [string, string];
const cordPath = (path: string, cord: Cord) =>
  typeof cord === "string"
    ? `<path d="${path}" stroke="${cord}" stroke-width="1.8" fill="none"/>`
    : either(
        `<path d="${path}" stroke="${cord[1]}" stroke-width="3.6" fill="none"/><path d="${path}" stroke="${cord[0]}" stroke-width="1.6" fill="none"/>`,
      );
const cordColor = (cord: Cord) => (typeof cord === "string" ? cord : cord[0]);
const edged = (edge: string | undefined, width: number) =>
  edge ? ` stroke="${edge}" stroke-width="${width}" stroke-linejoin="round"` : "";

const star4 = (x: number, y: number, r: number, f: string) =>
  `<path d="M${n(x)} ${n(y - r)}Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + r)}Q${n(x)} ${n(y)} ${n(x - r)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y - r)}Z" fill="${f}"/>`;
const star5 = (x: number, y: number, r: number, f: string, edge?: string) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? r * 0.42 : r;
    return `${n(x + Math.cos(a) * radius)} ${n(y + Math.sin(a) * radius)}`;
  });
  return `<path d="M${pts.join("L")}Z" fill="${f}"${edged(edge, 1.2)}/>`;
};
/**
 * A firework as it bursts: streaks thrown out from the middle, bending under
 * their own weight, each ending in a spark, with an inner ring and the trail
 * it rose on. Drawn only after dark.
 */
const firework = (x: number, y: number, r: number, streak: string, spark: string, rays = 18) => {
  const streaks = Array.from({ length: rays }, (_, i) => {
    const a = (i / rays) * Math.PI * 2 + (i % 2 ? 0.09 : 0);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const len = r * (i % 3 === 0 ? 1 : 0.86);
    const droop = r * 0.16;
    const ex = x + c * len;
    const ey = y + sn * len + droop;
    return (
      `<path d="M${n(x + c * r * 0.18)} ${n(y + sn * r * 0.18)}Q${n(x + c * len * 0.62)} ${n(y + sn * len * 0.62)} ${n(ex)} ${n(ey)}" stroke="${streak}" stroke-width="1.5" fill="none" stroke-linecap="round"/>` +
      `<circle cx="${n(ex)}" cy="${n(ey)}" r="2.1" fill="${spark}"/>` +
      `<circle cx="${n(ex + c * r * 0.06)}" cy="${n(ey + r * 0.13)}" r="1.1" fill="${streak}"/>`
    );
  }).join("");
  const ring = Array.from({ length: Math.round(rays / 2) }, (_, i) => {
    const a = (i / Math.round(rays / 2)) * Math.PI * 2 + 0.2;
    return `<circle cx="${n(x + Math.cos(a) * r * 0.42)}" cy="${n(y + Math.sin(a) * r * 0.42 + r * 0.04)}" r="1.4" fill="${spark}"/>`;
  }).join("");
  return (
    `<g data-firework="1" data-either="1">` +
    `<path d="M${n(x - r * 0.12)} ${n(y + r * 2)}Q${n(x - r * 0.02)} ${n(y + r * 1.1)} ${n(x)} ${n(y + r * 0.3)}" stroke="${streak}" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-dasharray="2 4"/>` +
    streaks +
    ring +
    `<circle cx="${n(x)}" cy="${n(y)}" r="2.6" fill="${spark}"/>` +
    `</g>`
  );
};

const heart = (f: string, edge?: string) =>
  `<path d="M0 7C-4-3-17-3-17 8C-17 16-7 22 0 28C7 22 17 16 17 8C17-3 4-3 0 7Z" fill="${f}"${edged(edge, 1.4)}/>`;
const shamrock = (f: string) =>
  [0, 120, 240]
    .map(
      (r) =>
        `<path transform="rotate(${r})" d="M0 0C-4-6-14-8-14-16C-14-22-6-24 0-18C6-24 14-22 14-16C14-8 4-6 0 0Z" fill="${f}"/>`,
    )
    .join("") +
  `<path d="M0 2Q4 14 10 22" stroke="${f}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
const blossom = (petal: string, middle: string) =>
  [0, 72, 144, 216, 288]
    .map(
      (r) => `<ellipse transform="rotate(${r}) translate(0 -9)" rx="6.5" ry="9" fill="${petal}"/>`,
    )
    .join("") + on(petal, `<circle r="4" fill="${middle}"/>`);
const egg = (base: string, band: string, dot: string, edge?: string) =>
  `<path d="M0-24C11-24 18-6 18 6C18 18 10 26 0 26C-10 26-18 18-18 6C-18-6-11-24 0-24Z" fill="${base}"${edged(edge, 1.6)}/>` +
  on(
    base,
    `<path d="M-17 2L-11-4L-5 2L1-4L7 2L13-4L17 0" stroke="${band}" stroke-width="3" fill="none" stroke-linejoin="round"/>` +
      `<circle cx="-7" cy="14" r="2.8" fill="${dot}"/><circle cx="2" cy="17" r="2.8" fill="${dot}"/><circle cx="10" cy="13" r="2.8" fill="${dot}"/>`,
  );
const tulip = (bloom: string, stem: string) =>
  `<path d="M0 0V40" stroke="${stem}" stroke-width="3" stroke-linecap="round"/><path d="M0 34C-12 26-14 14-12 8C-6 14-2 22 0 30Z" fill="${stem}"/>` +
  `<path d="M-11-14C-11-2-6 6 0 6C6 6 11-2 11-14L5-8L0-16L-5-8Z" fill="${bloom}"/>`;
const maple = (f: string, vein: string) =>
  `<path d="M0-22L4-12L12-16L10-6L20-4L12 2L16 8L6 8L4 16L0 12L-4 16L-6 8L-16 8L-12 2L-20-4L-10-6L-12-16L-4-12Z" fill="${f}"/>` +
  `<path d="M0 12V26" stroke="${f}" stroke-width="2.4" stroke-linecap="round"/>` +
  on(
    f,
    `<path d="M0 10L-8-2M0 10L8-2M0 10V-14" stroke="${vein}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  );
const oak = (f: string, vein: string) =>
  `<path d="M0-20C5-18 3-12 7-11C12-10 9-4 12-2C15 1 10 5 11 8C12 12 5 12 3 16L0 22L-3 16C-5 12-12 12-11 8C-10 5-15 1-12-2C-9-4-12-10-7-11C-3-12-5-18 0-20Z" fill="${f}"/>` +
  on(f, `<path d="M0-16V16" stroke="${vein}" stroke-width="1.6"/>`);
const bat = (f: string, edge?: string) =>
  `<path d="M0 0C-3-4-6-4-8-2C-10-6-15-8-20-6C-17-4-16-1-16 2C-13 0-10 1-8 3C-6 1-3 1 0 4C3 1 6 1 8 3C10 1 13 0 16 2C16-1 17-4 20-6C15-8 10-6 8-2C6-4 3-4 0 0Z" fill="${f}"${edged(edge, 1.4)}/>`;
// The night's moon in its phase, lit on the right while it waxes; none near new.
const moon = (x: number, y: number, r: number, f: string, mark: string, age: number) => {
  if (!moonShows(age)) return "";
  const lit = moonLit(age);
  return (
    glow(x, y, r * 1.4, f, n(0.16 * (0.4 + 0.6 * lit))) +
    `<path transform="translate(${x} ${y})" d="${moonPath(age, r)}" fill="${f}"/>` +
    (lit > 0.9
      ? on(
          f,
          `<circle cx="${n(x - r * 0.3)}" cy="${n(y - r * 0.22)}" r="${n(r * 0.17)}" fill="${mark}"/><circle cx="${n(x + r * 0.3)}" cy="${n(y + r * 0.3)}" r="${n(r * 0.12)}" fill="${mark}"/>`,
        )
      : "")
  );
};
const snowflake = (f: string, edge?: string) => {
  const arms = (color: string, extra: number) =>
    [0, 60, 120]
      .map(
        (r) =>
          `<g transform="rotate(${r})"><path d="M0-20V20" stroke="${color}" stroke-width="${2.4 + extra}" stroke-linecap="round"/><path d="M-5-15L0-10L5-15M-5 15L0 10L5 15" stroke="${color}" stroke-width="${2 + extra}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`,
      )
      .join("");
  return edge ? either(arms(edge, 2.2) + arms(f, 0)) : arms(f, 0);
};
const pumpkin = (body: string, rib: string, stem: string) =>
  `<ellipse cx="-11" cy="0" rx="13" ry="17" fill="${body}"/><ellipse cx="11" cy="0" rx="13" ry="17" fill="${body}"/><ellipse cx="0" cy="0" rx="13" ry="18" fill="${body}"/>` +
  on(
    body,
    `<path d="M-6-15Q-10 0-6 15M6-15Q10 0 6 15" stroke="${rib}" stroke-width="1.8" fill="none"/>`,
  ) +
  `<path d="M0-17C0-22 2-25 5-27" stroke="${stem}" stroke-width="3.6" fill="none" stroke-linecap="round"/>`;
const stocking = (sock: string, cuff: string, edge?: string, heel = cuff) =>
  `<path d="M-8-12H8V6C8 10 11 12 15 14C22 17 20 28 11 28H-1C-8 28-11 22-8 16Z" fill="${sock}"${edged(edge, 1.6)}/>` +
  on(sock, `<path d="M8 18C13 18 16 22 16 26L12 28C12 24 10 21 7 21Z" fill="${heel}"/>`) +
  `<rect x="-11" y="-20" width="22" height="9" rx="3" fill="${cuff}"/>`;
const jackOLantern = (body: string, stem: string, face: string) =>
  `<ellipse cx="-11" cy="0" rx="13" ry="17" fill="${body}"/><ellipse cx="11" cy="0" rx="13" ry="17" fill="${body}"/><ellipse cx="0" cy="0" rx="13" ry="18" fill="${body}"/>` +
  on(
    body,
    `<path d="M-11-5L-6-10L-2-5ZM2-5L6-10L11-5ZM-12 4Q0 14 12 4L8 6L5 3L2 7L-2 3L-5 7L-8 4Z" fill="${face}"/>`,
  ) +
  `<path d="M0-17C0-22 2-25 5-27" stroke="${stem}" stroke-width="3.6" fill="none" stroke-linecap="round"/>`;
const wheat = (f: string) =>
  `<path d="M0 30Q-2 0 0-30" stroke="${f}" stroke-width="2.2" fill="none"/>` +
  Array.from(
    { length: 5 },
    (_, i) =>
      `<ellipse cx="-4" cy="${-26 + i * 7}" rx="3" ry="6" transform="rotate(-28 -4 ${-26 + i * 7})" fill="${f}"/><ellipse cx="4" cy="${-23 + i * 7}" rx="3" ry="6" transform="rotate(28 4 ${-23 + i * 7})" fill="${f}"/>`,
  ).join("");
const gift = (box: string, ribbon: string, bow = ribbon) =>
  `<rect x="-17" y="-12" width="34" height="28" rx="2" fill="${box}"/><rect x="-19" y="-18" width="38" height="9" rx="2" fill="${box}"/>` +
  on(box, `<path d="M0-18V16" stroke="${ribbon}" stroke-width="5"/>`) +
  `<path d="M0-18C-6-28-16-26-12-19C-9-15-3-17 0-18C3-17 9-15 12-19C16-26 6-28 0-18Z" fill="${bow}"/>`;
const tree = (green: string, trunk: string, starColor: string, balls: string[]) =>
  `<path d="M0-44L18-14H8L24 12H10L28 38H-28L-10 12H-24L-8-14H-18Z" fill="${green}"/>` +
  `<rect x="-5" y="38" width="10" height="10" rx="1" fill="${trunk}"/>` +
  star5(0, -48, 9, starColor) +
  on(
    green,
    `<path d="M-11-14Q2-6 13-16M-18 12Q0 22 19 10" stroke="${balls[0]}" stroke-width="2" fill="none" stroke-linecap="round"/>` +
      [
        [-7, -18],
        [9, 2],
        [-12, 22],
        [6, 28],
        [18, 30],
        [-3, 8],
      ]
        .map(
          ([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${balls[i % balls.length]}"/>`,
        )
        .join(""),
  );
const reindeer = (f: string) =>
  `<path d="M0 0C6-2 12-2 16 0L19-6L21-6L19 1C17 4 12 5 8 5L6 12H4L4 5L-2 5L-4 12H-6L-4 4C-6 2-6 1 0 0Z" fill="${f}"/><path d="M19-6L16-12M19-6L23-11" stroke="${f}" stroke-width="1.6" stroke-linecap="round"/>`;
/** Santa's sleigh led by three reindeer, Rudolph in front, flying right, about 126 wide. */
const sleigh = (f: string, nose: string) =>
  `<path d="M0 0H26C30 0 32-4 32-8L36-8C36 2 32 8 24 8H2C-2 8-4 6-4 2Z" fill="${f}"/><path d="M4-1V-10H22V-1Z" fill="${f}"/><circle cx="10" cy="-14" r="4.5" fill="${f}"/><path d="M16-1C14-14 30-18 31-4Z" fill="${f}"/>` +
  `<path d="M-6 12H34" stroke="${f}" stroke-width="2" stroke-linecap="round"/><path d="M33-5L100-3" stroke="${f}" stroke-width="1.2"/>` +
  [52, 78, 104].map((x) => at(x, -4, 1, reindeer(f))).join("") +
  `<circle cx="125.4" cy="-7" r="2.4" fill="${nose}"/>`;
const curve = (x0: number, x1: number, y: number, sag: number) => {
  const point = (t: number) => [x0 + (x1 - x0) * t, y + sag * 4 * t * (1 - t)] as const;
  return { point, path: `M${x0} ${y}Q${n((x0 + x1) / 2)} ${n(y + sag * 2)} ${x1} ${y}` };
};
const pennants = (
  x0: number,
  x1: number,
  y: number,
  sag: number,
  colors: string[],
  cord: Cord,
  charm?: (i: number) => string,
) => {
  const { point, path } = curve(x0, x1, y, sag);
  const w = ((x1 - x0) / colors.length) * 0.4;
  return (
    cordPath(path, cord) +
    colors
      .map((color, i) => {
        const [x, yy] = point((i + 0.5) / colors.length);
        return (
          `<path d="M${n(x - w)} ${n(yy - 1)}L${n(x + w)} ${n(yy - 1)}L${n(x)} ${n(yy + w * 1.7)}Z" fill="${color}"/>` +
          (charm ? on(color, at(x, yy + w * 0.5, w / 38, charm(i))) : "")
        );
      })
      .join("")
  );
};
const lights = (
  x0: number,
  x1: number,
  y: number,
  sag: number,
  colors: string[],
  wire: Cord,
  count: number,
) => {
  const { point, path } = curve(x0, x1, y, sag);
  return (
    cordPath(path, wire) +
    Array.from({ length: count }, (_, i) => {
      const [x, yy] = point((i + 0.5) / count);
      const c = colors[i % colors.length];
      return `${glow(x, yy + 9, 11, c, 0.2)}<rect x="${n(x - 2.8)}" y="${n(yy - 1)}" width="5.6" height="4.4" rx="1" fill="${cordColor(wire)}"/><ellipse cx="${n(x)}" cy="${n(yy + 9)}" rx="4.4" ry="6.6" fill="${c}"/>`;
    }).join("")
  );
};
const confetti = (pieces: [number, number, number, string][]) =>
  pieces
    .map(([x, y, r, f], i) =>
      i % 3 === 2
        ? `<circle cx="${x}" cy="${y}" r="3.4" fill="${f}"/>`
        : `<rect x="${x - 3}" y="${y - 6}" width="6" height="12" rx="1" transform="rotate(${r} ${x} ${y})" fill="${f}"/>`,
    )
    .join("");
const streamer = (x: number, y: number, f: string) =>
  `<path d="M${x} ${y}C${x + 14} ${y + 8} ${x - 8} ${y + 20} ${x + 6} ${y + 30}S${x - 4} ${y + 50} ${x + 10} ${y + 60}" stroke="${f}" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
const butterfly = (wing: string, body: string) =>
  `<path d="M0 0C-6-12-20-14-18-2C-16 6-6 4 0 0C-4 8-14 16-6 18C0 18 0 8 0 0ZM0 0C6-12 20-14 18-2C16 6 6 4 0 0C4 8 14 16 6 18C0 18 0 8 0 0Z" fill="${wing}" stroke="${body}" stroke-width="1.2"/><path d="M0-7V9" stroke="${body}" stroke-width="2.4" stroke-linecap="round"/>`;
/** A lovebird perched facing right, its feet at y 17; `mirror` turns it to face left. */
const lovebird = (x: number, y: number, s: number, c: Bird, mirror = false) =>
  `<g transform="translate(${n(x)} ${n(y)}) scale(${mirror ? -s : s} ${s})">` +
  `<path d="M-1 11V17M5 10V17" stroke="${c.feet}" stroke-width="1.8" stroke-linecap="round"/>` +
  `<path d="M-26 8L-16 2C-16-6-8-12 0-12C2-18 8-22 14-20C20-18 22-12 20-6C18 4 12 12 0 13C-8 14-14 12-18 8Z" fill="${c.body}"${edged(c.edge, 1.4)}/>` +
  `<path d="M20-13L28-9.5L20-6Z" fill="${c.beak}"${edged(c.edge, 1)}/>` +
  on(
    c.body,
    `<path d="M-14 0C-8-8 4-6 8 1C2 7-8 8-14 0Z" fill="${c.wing}"/><circle cx="14" cy="-13" r="1.9" fill="${c.eye}"/>`,
  ) +
  `</g>`;
type Bird = { body: string; wing: string; beak: string; eye: string; feet: string; edge?: string };
/**
 * Two lovebirds perched on a branch at y, facing each other a little apart,
 * each holding the string of a heart balloon in its beak.
 */
const lovebirds = (
  x: number,
  y: number,
  s: number,
  c: Bird,
  balloons: readonly [string, string],
  cord: string,
) => {
  const birdY = y - 17 * s;
  const tipY = birdY - 9.5 * s;
  const balloon = (tipX: number, bx: number, by: number, color: string) => {
    const hs = 0.5 * s;
    const bottom = by + 28 * hs;
    return (
      `<path d="M${n(tipX)} ${n(tipY)}Q${n((tipX + bx) / 2 + (bx < tipX ? 8 : -8) * s)} ${n((tipY + bottom) / 2)} ${n(bx)} ${n(bottom + 3 * s)}" stroke="${cord}" stroke-width="1.2" fill="none"/>` +
      at(bx, by, hs, heart(color, c.edge)) +
      `<path d="M${n(bx - 2.4 * s)} ${n(bottom + 3.4 * s)}L${n(bx)} ${n(bottom - 0.6 * s)}L${n(bx + 2.4 * s)} ${n(bottom + 3.4 * s)}Z" fill="${color}"/>`
    );
  };
  return (
    balloon(x - 9 * s, x - 26 * s, birdY - 74 * s, balloons[0]) +
    balloon(x + 9 * s, x + 22 * s, birdY - 84 * s, balloons[1]) +
    lovebird(x - 37 * s, birdY, s, c) +
    lovebird(x + 37 * s, birdY, s, c, true)
  );
};
/** A branch across from (x0, y) to (x1, y), with leaves along it. */
const branch = (x0: number, x1: number, y: number, wood: string, leaf: string) =>
  `<path d="M${x0} ${y + 4}Q${n((x0 + x1) / 2)} ${y - 3} ${x1} ${y + 2}" stroke="${wood}" stroke-width="5" fill="none" stroke-linecap="round"/>` +
  [0.12, 0.3, 0.72, 0.9]
    .map((t, i) => {
      const lx = x0 + (x1 - x0) * t;
      return `<ellipse cx="${n(lx)}" cy="${n(y + (i % 2 ? 7 : -6))}" rx="7" ry="3.6" transform="rotate(${i % 2 ? 24 : -24} ${n(lx)} ${n(y + (i % 2 ? 7 : -6))})" fill="${leaf}"/>`;
    })
    .join("");
/**
 * A heart run through by an arrow, as on a valentine: the shaft crosses the
 * front of the heart from its tail to the middle, then runs behind it, and
 * the head comes out the far side.
 */
const piercedHeart = (x: number, y: number, s: number, f: string, shaft: string, rim: string) => {
  const angle = -28;
  const a = (angle * Math.PI) / 180;
  const pt = (d: number) => [n(x + Math.cos(a) * d * s), n(y + Math.sin(a) * d * s)] as const;
  const [x0, y0] = pt(-48);
  const [x1, y1] = pt(48);
  const [xm, ym] = pt(2);
  const line = (fx: number, fy: number, tx: number, ty: number, color: string, width: number) =>
    `<path d="M${fx} ${fy}L${tx} ${ty}" stroke="${color}" stroke-width="${n(width * s)}" stroke-linecap="round"/>`;
  return (
    line(xm, ym, x1, y1, shaft, 2.6) +
    `<g transform="translate(${x1} ${y1}) rotate(${angle}) scale(${s})"><path d="M10 0L-2-6V6Z" fill="${shaft}"/></g>` +
    at(x, y - 12 * s, s, heart(f)) +
    either(line(x0, y0, xm, ym, rim, 5.2) + line(x0, y0, xm, ym, shaft, 2.6)) +
    `<g transform="translate(${x0} ${y0}) rotate(${angle}) scale(${s})"><path d="M0 0L-6-7H-14L-8 0L-14 7H-6Z" fill="${shaft}"/><path d="M8 0L2-7H-6L0 0L-6 7H2Z" fill="${shaft}"/></g>`
  );
};
const holly = (leaf: string, berry: string) =>
  [-1, 1]
    .map(
      (side) =>
        `<path transform="scale(${side} 1) rotate(-14)" d="M2 0Q6-6 10-3Q12-9 16-5Q20-9 22-3Q28-3 29 1Q23 4 22 7Q20 11 16 7Q12 11 10 5Q6 7 2 0Z" fill="${leaf}"/>`,
    )
    .join("") +
  `<circle cx="-3.6" cy="3" r="3.6" fill="${berry}"/><circle cx="3.6" cy="3" r="3.6" fill="${berry}"/><circle cx="0" cy="-2.6" r="3.6" fill="${berry}"/>`;
const bauble = (f: string, cap: string, shine: string) =>
  `<circle r="10" fill="${f}"/><rect x="-3.5" y="-13.5" width="7" height="4.5" rx="1" fill="${cap}"/>` +
  on(
    f,
    `<path d="M-6.5-2.5Q-5.5-7-1.5-7.5" stroke="${shine}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  );
/** A turkey facing out, its tail fanned behind it. */
const turkey = (outer: string[], inner: string[], body: string, head: string, edge: string) =>
  [-75, -50, -25, 0, 25, 50, 75]
    .map(
      (r, i) =>
        `<g transform="rotate(${r})"><ellipse cx="0" cy="-26" rx="8.5" ry="20" fill="${outer[i % outer.length]}"/>` +
        on(
          outer[i % outer.length],
          `<ellipse cx="0" cy="-20" rx="5" ry="12" fill="${inner[i % inner.length]}"/>`,
        ) +
        `</g>`,
    )
    .join("") +
  `<ellipse cx="0" cy="8" rx="15" ry="16" fill="${body}"${edged(edge, 1.4)}/>` +
  on(
    body,
    `<circle cx="0" cy="-10" r="8.5" fill="${head}"/>` +
      on(
        head,
        `<circle cx="-3.2" cy="-12" r="1.7" fill="#2A1A0E"/><circle cx="3.2" cy="-12" r="1.7" fill="#2A1A0E"/><path d="M-3-8.6H3L0-4Z" fill="#D9701A"/><path d="M1.6-6.4C4-6 4.4-2 2.4 0C1-1.6 0.6-4 1.6-6.4Z" fill="#C8303A"/>`,
      ),
  ) +
  `<path d="M-5 23V29M-5 29L-9 32M-5 29L-1 32M5 23V29M5 29L1 32M5 29L9 32" stroke="${edge}" stroke-width="2" stroke-linecap="round"/>`;
const ghost = (f: string, face: string) =>
  `<path d="M-18 20V-6C-18-18-10-26 0-26C10-26 18-18 18-6V20L12 14L6 20L0 14L-6 20L-12 14Z" fill="${f}"/>` +
  on(
    f,
    `<ellipse cx="-6.5" cy="-8" rx="2.8" ry="4" fill="${face}"/><ellipse cx="6.5" cy="-8" rx="2.8" ry="4" fill="${face}"/><ellipse cx="0" cy="3" rx="3.2" ry="4.4" fill="${face}"/>`,
  );
const spider = (x: number, top: number, y: number, f: string) =>
  `<path d="M${x} ${top}V${y - 6}" stroke="${f}" stroke-width="1.3"/>` +
  `<path d="M${x - 4} ${y - 2}L${x - 11} ${y - 7}M${x - 4} ${y + 1}L${x - 12} ${y}M${x - 4} ${y + 3}L${x - 10} ${y + 8}M${x + 4} ${y - 2}L${x + 11} ${y - 7}M${x + 4} ${y + 1}L${x + 12} ${y}M${x + 4} ${y + 3}L${x + 10} ${y + 8}" stroke="${f}" stroke-width="1.8" stroke-linecap="round"/>` +
  `<circle cx="${x}" cy="${y + 1}" r="5.4" fill="${f}"/><circle cx="${x}" cy="${y - 5}" r="3.4" fill="${f}"/>`;
/** A silhouette edged as one shape: its parts over a halo of the edge. */
const silhouette = (parts: string[], f: string, edge: string) =>
  either(
    parts
      .map(
        (d) =>
          `<path d="${d}" fill="${edge}" stroke="${edge}" stroke-width="3" stroke-linejoin="round"/>`,
      )
      .join("") + parts.map((d) => `<path d="${d}" fill="${f}"/>`).join(""),
  );
/** A witch on her broom, flying right. */
const WITCH = [
  "M-34 7L30-3L30-0.6L-34 9.4Z",
  "M-33 8L-50-1L-53 8L-50 17Z",
  "M0 5L6-18L14-18L19 3Z",
  "M7-18C-6-16-16-8-26-1L-4 4Z",
  "M5.5-22A4.5 4.5 0 1 0 14.5-22A4.5 4.5 0 1 0 5.5-22Z",
  "M13.6-23L18.4-21L13.6-19.6Z",
  "M0-25L21-27.6L21-25.4L0-22.8Z",
  "M5-25L11-38L18-41L14-35.6L16-26Z",
  "M14 2L22 10L27 9L25 12.6L18 11.6L11 4Z",
];
const leprechaunHat = (felt: string, band: string, buckle: string) =>
  `<ellipse cx="0" cy="14" rx="30" ry="6" fill="${felt}"/><path d="M-18 13L-15-20C-6-23 6-23 15-20L18 13Z" fill="${felt}"/>` +
  on(felt, `<rect x="-17" y="2" width="34" height="8" fill="${band}"/>`) +
  on(
    band,
    `<rect x="-5" y="1" width="10" height="10" rx="1.4" fill="none" stroke="${buckle}" stroke-width="2.4"/>`,
  );
const coin = (x: number, y: number, gold: string, edge: string) =>
  `<circle cx="${x}" cy="${y}" r="5" fill="${gold}"${edged(edge, 1.2)}/>`;
const potOfGold = (pot: string, gold: string, edge: string) =>
  `<path d="M-10-12C-6-20 6-20 10-12Z" fill="${gold}"/><circle cx="-8" cy="-14" r="4" fill="${gold}"/><circle cx="7" cy="-15" r="4" fill="${gold}"/><circle cx="0" cy="-18" r="4" fill="${gold}"/>` +
  `<path d="M-15-10H15L13 8C12 14 7 17 0 17C-7 17-12 14-13 8Z" fill="${pot}"${edged(edge, 1.4)}/>` +
  `<rect x="-17" y="-13" width="34" height="5" rx="2.5" fill="${pot}"${edged(edge, 1.4)}/>`;
const bunny = (f: string, inner: string, eye: string) =>
  `<ellipse transform="rotate(-12 -6 -30)" cx="-6" cy="-30" rx="5" ry="14" fill="${f}"/><ellipse transform="rotate(12 6 -30)" cx="6" cy="-30" rx="5" ry="14" fill="${f}"/>` +
  `<ellipse cx="0" cy="14" rx="16" ry="17" fill="${f}"/><circle cx="0" cy="-10" r="12" fill="${f}"/><circle cx="15" cy="22" r="5" fill="${f}"/>` +
  on(
    f,
    `<ellipse transform="rotate(-12 -6 -30)" cx="-6" cy="-30" rx="2.2" ry="9" fill="${inner}"/><ellipse transform="rotate(12 6 -30)" cx="6" cy="-30" rx="2.2" ry="9" fill="${inner}"/>` +
      `<circle cx="-4.5" cy="-12" r="1.8" fill="${eye}"/><circle cx="4.5" cy="-12" r="1.8" fill="${eye}"/><path d="M-2.4-7H2.4L0-4.6Z" fill="${inner}"/><path d="M-7 24Q-3 30 1 24M1 24Q5 30 9 24" stroke="${inner}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  );
const shades = (lens: string) =>
  `<rect x="-24" y="-12" width="20" height="13" rx="5" fill="${lens}"/><rect x="4" y="-12" width="20" height="13" rx="5" fill="${lens}"/><path d="M-4-8Q0-11 4-8" stroke="${lens}" stroke-width="2.4" fill="none"/>` +
  `<path d="M-12 10Q0 19 12 10" stroke="${lens}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
const beachBall = (base: string, a: string, b: string) =>
  `<circle r="14" fill="${base}"/>` +
  on(
    base,
    `<path d="M0-14C-8-8-8 8 0 14C-14 12-16-10 0-14Z" fill="${a}"/><path d="M0-14C8-8 8 8 0 14C14 12 16-10 0-14Z" fill="${b}"/>`,
  );
/**
 * The Stars and Stripes on a pole, waving from it: thirteen stripes, red at
 * top and bottom, and the blue canton over the top seven, with its stars.
 */
const flag = (
  white: string,
  red: string,
  blue: string,
  star: string,
  pole: string,
  length = 92,
) => {
  const W = 60;
  const H = 32;
  const stripe = H / 13;
  const wave = (x: number) => 2.8 * Math.sin((x / W) * Math.PI * 2.2 - 0.5) * (0.35 + x / W);
  const band = (v0: number, v1: number, x0: number, x1: number) => {
    const xs = Array.from({ length: Math.ceil((x1 - x0) / 3) + 1 }, (_, i) =>
      Math.min(x1, x0 + i * 3),
    );
    const top = xs.map((x) => `${n(x)} ${n(v0 + wave(x))}`);
    const bottom = [...xs].reverse().map((x) => `${n(x)} ${n(v1 + wave(x))}`);
    return `M${top.join("L")}L${bottom.join("L")}Z`;
  };
  const canton = W * 0.4;
  const stars = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 6 - (row % 2); col += 1) {
      const x = 2 + 2.2 + col * 3.6 + (row % 2) * 1.8;
      stars.push(
        `<circle cx="${n(x)}" cy="${n(2.3 + row * 3.4 + wave(x))}" r="0.8" fill="${star}"/>`,
      );
    }
  }
  return (
    `<path d="M0-2V${length}" stroke="${pole}" stroke-width="2.6" stroke-linecap="round"/><circle cx="0" cy="-5" r="3.2" fill="${pole}"/>` +
    `<path d="${band(0, H, 2, 2 + W)}" fill="${white}"/>` +
    on(
      white,
      Array.from(
        { length: 7 },
        (_, k) =>
          `<path d="${band(2 * k * stripe, (2 * k + 1) * stripe, 2, 2 + W)}" fill="${red}"/>`,
      ).join("") + `<path d="${band(0, 7 * stripe, 2, 2 + canton)}" fill="${blue}"/>`,
    ) +
    on(blue, stars.join(""))
  );
};
const snowman = (
  snow: string,
  scarf: string,
  nose: string,
  coal: string,
  hat: string,
  edge: string,
) =>
  `<path d="M-14 4L-30-8M-26-5L-31-1M14 4L30-8M26-5L31-1" stroke="#E8C9A8" stroke-width="2.2" stroke-linecap="round"/>` +
  `<circle cx="0" cy="16" r="17" fill="${snow}"/><circle cx="0" cy="-10" r="11.5" fill="${snow}"/>` +
  on(
    snow,
    `<path d="M-10-1H10V4H-10Z" fill="${scarf}"/><path d="M4 2H10L12 16H6Z" fill="${scarf}"/>` +
      `<circle cx="-4" cy="-13" r="1.7" fill="${coal}"/><circle cx="4" cy="-13" r="1.7" fill="${coal}"/><path d="M0-10L9-8L0-7Z" fill="${nose}"/>` +
      `<circle cx="0" cy="11" r="1.8" fill="${coal}"/><circle cx="0" cy="18" r="1.8" fill="${coal}"/><circle cx="0" cy="25" r="1.8" fill="${coal}"/>`,
  ) +
  `<path d="M-13-20H13V-17H-13ZM-8-20V-33H8V-20Z" fill="${hat}"${edged(edge, 1.4)}/>`;
const candyCane = (white: string, red: string) =>
  `<path d="M0 30V-6C0-16 14-16 14-6" stroke="${white}" stroke-width="7" fill="none" stroke-linecap="round"/>` +
  on(
    white,
    `<path d="M0 30V-6C0-16 14-16 14-6" stroke="${red}" stroke-width="7" fill="none" stroke-dasharray="4 5"/>`,
  );
const goose = (x: number, y: number, f: string) =>
  `<path d="M${n(x - 10)} ${n(y + 3)}Q${n(x - 5)} ${n(y - 4)} ${x} ${y}Q${n(x + 5)} ${n(y - 4)} ${n(x + 10)} ${n(y + 3)}" stroke="${f}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Released balloons drifting up, their ribbons trailing. */
const balloon = (f: string, ribbon: string, edge?: string) =>
  `<path d="M0 18C-4 26 4 32 0 40C-3 46 2 50 0 54" stroke="${ribbon}" stroke-width="1.3" fill="none"/>` +
  `<path d="M0-18C10-18 16-10 16 -1C16 10 8 17 0 18C-8 17-16 10-16-1C-16-10-10-18 0-18Z" fill="${f}"${edged(edge, 1.3)}/>` +
  `<path d="M-3 21L0 17L3 21Z" fill="${f}"/>` +
  on(
    f,
    `<path d="M-8-9C-6-13-2-14 1-14" stroke="#FFFFFF" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.7"/>`,
  );
/** A hot-air balloon: its striped envelope, the ropes and the basket under it. */
const hotAirBalloon = (stripes: readonly [string, string], basket: string, edge?: string) =>
  `<path d="M-14 26L-6 40M14 26L6 40" stroke="${basket}" stroke-width="1.4"/>` +
  `<path d="M0-30C18-30 28-16 28-2C28 12 18 22 12 28H-12C-18 22-28 12-28-2C-28-16-18-30 0-30Z" fill="${stripes[0]}"${edged(edge, 1.4)}/>` +
  on(
    stripes[0],
    `<path d="M0-30C-9-24-12-10-12-2C-12 10-8 20-5 28H5C8 20 12 10 12-2C12-10 9-24 0-30Z" fill="${stripes[1]}"/>`,
  ) +
  `<rect x="-7" y="39" width="14" height="10" rx="2" fill="${basket}"${edged(edge, 1.2)}/>`;
/** A jet seen from the side, nose to the right. */
const jet = (f: string) =>
  `<path d="M-16 0L12-3C17-3 20-1 20 0C20 1 17 3 12 3L-16 2Z" fill="${f}"/><path d="M-2-1L-10-10H-6L6-1ZM-2 2L-10 10H-6L6 2ZM-16 0L-20-8H-16L-10 0Z" fill="${f}"/>`;
/** A cardinal in flight, wings up, facing right. */
/** A cardinal flying toward us: wings up, crest, a small orange beak. */
const cardinal = (body: string, mask: string) =>
  `<path d="M-20-4C-14-13-5-11 0-4C5-11 14-13 20-4C13-6 6-4 0 4C-6-4-13-6-20-4Z" fill="${body}"/>` +
  `<ellipse cx="0" cy="2" rx="5" ry="8" fill="${body}"/><path d="M-3-4L-1-13L3-4Z" fill="${body}"/>` +
  on(
    body,
    `<path d="M-3-1H3L0 4Z" fill="${mask}"/><path d="M-1.6 0L0 3.4L1.6 0Z" fill="#F2A23A"/>`,
  );
/** A crow in flight. */
const crow = (f: string) =>
  `<path d="M-16 0C-10-8-4-8 0-2C4-8 10-8 16 0C10-3 4-2 0 3C-4-2-10-3-16 0Z" fill="${f}"/>`;
const ground = (x: number, y: number, rx: number, f = "#000000") =>
  `<ellipse class="glow" cx="${x}" cy="${y}" rx="${rx}" ry="${n(rx * 0.16)}" fill="${f}" opacity="0.16"/>`;
const hardHat = (f: string, rim: string) =>
  `<path d="M-22 6C-22-12-10-22 0-22C10-22 22-12 22 6Z" fill="${f}"/><rect x="-28" y="4" width="56" height="7" rx="3.5" fill="${f}"/>` +
  on(f, `<path d="M0-22V4M-10-18V4M10-18V4" stroke="${rim}" stroke-width="2"/>`);
const popper = (cone: string, stripe: string) =>
  `<path d="M-18 26L-4-14L16-4Z" fill="${cone}"/>` +
  on(cone, `<path d="M-12 10L8 0M-8-2L12-8" stroke="${stripe}" stroke-width="3"/>`);
const envelope = (paper: string, line: string, seal: string) =>
  `<rect x="-30" y="-20" width="60" height="40" rx="3" fill="${paper}"/>` +
  on(
    paper,
    `<path d="M-29-18L0 4L29-18" stroke="${line}" stroke-width="2" fill="none"/>` +
      at(0, 0, 0.42, heart(seal)),
  );
const fourLeaf = (f: string) =>
  [45, 135, 225, 315]
    .map(
      (r) =>
        `<path transform="rotate(${r})" d="M0 0C-5-6-15-8-15-17C-15-23-6-25 0-18C6-25 15-23 15-17C15-8 5-6 0 0Z" fill="${f}"/>`,
    )
    .join("") +
  `<circle r="6" fill="${f}"/><path d="M0 2Q6 16 12 26" stroke="${f}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
const horseshoe = (f: string, nail: string) =>
  `<path d="M-14 16V-2C-14-14-6-20 0-20C6-20 14-14 14-2V16" stroke="${f}" stroke-width="8" fill="none" stroke-linecap="round"/>` +
  on(
    f,
    [
      [-14, 8],
      [-12, -10],
      [12, -10],
      [14, 8],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="${nail}"/>`)
      .join(""),
  );
const basket = (weave: string, line: string) =>
  `<path d="M-24-24C-24-46 24-46 24-24" stroke="${weave}" stroke-width="4" fill="none"/>` +
  `<path d="M-28-6H28L22 18H-22Z" fill="${weave}"/>` +
  on(
    weave,
    `<path d="M-25 2H25M-23 10H23M-10-6L-8 18M8-6L6 18" stroke="${line}" stroke-width="1.6"/>`,
  );
const chick = (f: string, beak: string, eye: string) =>
  `<circle cx="0" cy="6" r="12" fill="${f}"/><circle cx="6" cy="-8" r="8" fill="${f}"/>` +
  on(
    f,
    `<path d="M9-9L14-7L9-5Z" fill="${beak}"/><circle cx="8" cy="-10" r="1.6" fill="${eye}"/><path d="M-8 4C-4 0 2 2 4 6" stroke="${beak}" stroke-width="1.8" fill="none"/>`,
  );
const iceCream = (cone: string, line: string, scoops: readonly [string, string], cherry: string) =>
  `<path d="M-14-4L0 36L14-4Z" fill="${cone}"/>` +
  on(
    cone,
    `<path d="M-10 4L8 20M-4-4L12 10M10 4L-8 20M4-4L-12 10" stroke="${line}" stroke-width="1.4"/>`,
  ) +
  `<circle cx="0" cy="-10" r="13" fill="${scoops[0]}"/><circle cx="0" cy="-28" r="11" fill="${scoops[1]}"/>` +
  on(
    scoops[1],
    `<path d="M-5-32L-2-34M3-26L6-28M-4-22L-1-24M4-35L6-32" stroke="${cherry}" stroke-width="2" stroke-linecap="round"/>`,
  );
const topHat = (white: string, red: string, blue: string, star: string, brim: string) =>
  `<rect x="-17" y="-36" width="34" height="38" rx="2" fill="${white}"/><ellipse cx="0" cy="3" rx="30" ry="6" fill="${brim}"/>` +
  on(
    white,
    `<path d="M-11-36V2M0-36V2M11-36V2" stroke="${red}" stroke-width="5"/><rect x="-17" y="-12" width="34" height="9" fill="${blue}"/>`,
  ) +
  on(blue, star5(0, -7.5, 3.6, star));
const grill = (f: string, leg: string, smoke: string) =>
  `<path d="M-6-30C-12-40 2-44-4-56M6-30C0-40 14-44 8-56" stroke="${smoke}" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
  `<path d="M-14 6L-20 34M14 6L20 34M0 8V34" stroke="${leg}" stroke-width="3" stroke-linecap="round"/>` +
  `<path d="M-24-6H24C24 6 14 12 0 12C-14 12-24 6-24-6Z" fill="${f}"/><path d="M-22-10C-22-24-12-28 0-28C12-28 22-24 22-10Z" fill="${f}"/>` +
  `<rect x="-3" y="-34" width="6" height="6" rx="2" fill="${f}"/>`;
const acorn = (cap: string, nut: string) =>
  `<path d="M-9 0C-9 12-4 18 0 20C4 18 9 12 9 0Z" fill="${nut}"/><path d="M-11 1C-11-7-6-10 0-10C6-10 11-7 11 1Z" fill="${cap}"/><path d="M0-10V-15" stroke="${cap}" stroke-width="2.4" stroke-linecap="round"/>`;
const candyPail = (body: string, face: string, handle: string) =>
  `<path d="M-20-8C-20-30 20-30 20-8" stroke="${handle}" stroke-width="2.6" fill="none"/>` +
  `<path d="M-20-8H20L17 18C16 22 12 24 0 24C-12 24-16 22-17 18Z" fill="${body}"/>` +
  on(
    body,
    `<path d="M-11 0L-6-5L-2 0ZM2 0L6-5L11 0ZM-10 9Q0 18 10 9L7 11L4 8L1 12L-2 8L-5 12L-8 9Z" fill="${face}"/>`,
  );
/** White at the tip, orange in the middle, yellow at the wide end. */
const candyCorn = (tip: string, middle: string, end: string) =>
  `<path d="M-7 8Q0 10 7 8L0-12Z" fill="${tip}"/>` +
  on(
    tip,
    `<path d="M-4.6 1Q0 2.4 4.6 1L2.4-5Q0-4.4-2.4-5Z" fill="${middle}"/><path d="M-7 8Q0 10 7 8L4.8 2Q0 3.2-4.8 2Z" fill="${end}"/>`,
  );
const witchHat = (f: string, band: string, buckle: string) =>
  `<ellipse cx="0" cy="10" rx="30" ry="6" fill="${f}"/><path d="M-16 10L4-38L10-30L16 10Z" fill="${f}"/>` +
  on(f, `<rect x="-15" y="1" width="31" height="7" fill="${band}"/>`) +
  on(
    band,
    `<rect x="-3" y="0" width="8" height="9" rx="1" fill="none" stroke="${buckle}" stroke-width="2"/>`,
  );
/**
 * A pumpkin pie with a slice cut out at the front, the cut showing its
 * filling over the crust, and the slice served on a plate beside it.
 */
const pie = (
  crust: string,
  side: string,
  filling: string,
  cut: string,
  cream: string,
  plate: string,
) =>
  `<path d="M26.0 5.5V14.5A30 11 0 0 1-30 9V0A30 11 0 0 0 26.0 5.5Z" fill="${side}"/>` +
  `<path d="M0 0L27.2 -4.6V4.4L0 9Z" fill="${cut}"/>` +
  on(cut, `<path d="M0 6L27.2 1.4V4.4L0 9Z" fill="${crust}"/>`) +
  `<path d="M0 0L26.0 5.5A30 11 0 1 1 27.2 -4.6Z" fill="${crust}"/>` +
  on(crust, `<path d="M0 0L20.8 4.2A24 8.4 0 1 1 21.8 -3.5Z" fill="${filling}"/>`) +
  on(filling, `<path d="M-15-2C-15-7-6-8-5-3C-5-1-7 0-10 0C-13 0-15-1-15-2Z" fill="${cream}"/>`) +
  `<ellipse cx="50" cy="16" rx="19" ry="6.4" fill="${plate}"/>` +
  on(
    plate,
    `<path d="M36 12L58 15V19L36 15Z" fill="${cut}"/><path d="M58 9C62 11 62 16 58 19V15Z" fill="${side}"/>` +
      `<path d="M36 12L57 5C61 7 61 12 58 15Z" fill="${filling}"/>`,
  ) +
  on(filling, `<path d="M57 5C61 7 61 12 58 15L56 14C58 12 58 8 55 6Z" fill="${crust}"/>`);
/**
 * A mug of cocoa seen from a little above: the rim's round opening, the
 * inside wall at the back, the cocoa lower down with marshmallows on it.
 */
const mug = (f: string, wall: string, cocoa: string, marsh: string, steam: string) =>
  `<path d="M-6-28C-12-36 0-40-6-50M6-28C0-36 12-40 6-50" stroke="${steam}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` +
  `<path d="M16-9C28-9 29 12 16 12" stroke="${f}" stroke-width="5.5" fill="none" stroke-linecap="round"/>` +
  `<path d="M-18-18V15A18 5.5 0 0 0 18 15V-18Z" fill="${f}"/>` +
  `<ellipse cx="0" cy="-18" rx="18" ry="5.5" fill="${f}"/>` +
  on(f, `<ellipse cx="0" cy="-18" rx="15.5" ry="4.2" fill="${wall}"/>`) +
  on(
    wall,
    `<path d="M-14.6-16.6A15 3.6 0 0 1 14.6-16.6A15.5 4.2 0 0 1-14.6-16.6Z" fill="${cocoa}"/>`,
  ) +
  on(
    cocoa,
    `<rect x="-9" y="-18.5" width="6" height="4" rx="1" fill="${marsh}" transform="rotate(-8 -6 -16.5)"/>` +
      `<rect x="1" y="-19" width="6" height="4" rx="1" fill="${marsh}" transform="rotate(10 4 -17)"/>`,
  );
const gingerbread = (f: string, icing: string) =>
  `<circle cx="0" cy="-18" r="10" fill="${f}"/><path d="M-6-9H6L20-2C24 0 22 6 18 5L8 2V10L14 24C16 28 10 30 8 26L0 14L-8 26C-10 30-16 28-14 24L-8 10V2L-18 5C-22 6-24 0-20-2Z" fill="${f}"/>` +
  on(
    f,
    `<circle cx="-3.4" cy="-20" r="1.6" fill="${icing}"/><circle cx="3.4" cy="-20" r="1.6" fill="${icing}"/><path d="M-4-14Q0-11 4-14" stroke="${icing}" stroke-width="1.6" fill="none"/><circle cx="0" cy="0" r="1.8" fill="${icing}"/><circle cx="0" cy="7" r="1.8" fill="${icing}"/>`,
  );
const candle = (wax: string, flame: string) =>
  glow(0, -30, 22, flame, 0.3) +
  `<rect x="-7" y="-20" width="14" height="40" rx="2" fill="${wax}"/><path d="M0-36C5-30 4-24 0-22C-4-24-5-30 0-36Z" fill="${flame}"/>`;
const wreath = (leaf: string, berry: string, bow: string) =>
  `<circle r="28" fill="none" stroke="${leaf}" stroke-width="13"/>` +
  on(
    leaf,
    [20, 70, 130, 200, 250, 320]
      .map(
        (a) =>
          `<circle cx="${n(Math.cos((a * Math.PI) / 180) * 28)}" cy="${n(Math.sin((a * Math.PI) / 180) * 28)}" r="2.8" fill="${berry}"/>`,
      )
      .join(""),
  ) +
  `<path d="M0 26L-14 18L-14 36ZM0 26L14 18L14 36Z" fill="${bow}"/><path d="M-2 28L-8 46M2 28L8 46" stroke="${bow}" stroke-width="3.4" stroke-linecap="round"/>`;
const snowGlobe = (
  glass: string,
  snow: string,
  tree: string,
  lights: string[],
  collar: string,
  base: string,
  plaque: string,
) =>
  `<circle cy="-8" r="30" fill="${glass}"/>` +
  on(
    glass,
    `<path d="M27.5 4C14-2-14-2-27.5 4A30 30 0 0 0 27.5 4Z" fill="${snow}"/>` +
      `<rect x="-2" y="4" width="4" height="5" fill="#7A5236"/><path d="M0-30L9-17H5L13-6H7L15 5H-15L-7-6H-13L-5-17H-9Z" fill="${tree}"/>` +
      star5(0, -32, 4.5, snow) +
      `<path class="glow" d="M-21-25A24 24 0 0 1-6-34" stroke="${snow}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>` +
      [
        [-19, -14],
        [17, -22],
        [-14, -30],
        [21, -6],
        [-22, -2],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5" fill="${snow}"/>`)
        .join(""),
  ) +
  on(
    tree,
    [
      [-3, -18, 0],
      [4, -10, 1],
      [-6, -2, 1],
      [7, 2, 0],
      [0, -4, 0],
    ]
      .map(([x, y, i]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${lights[i]}"/>`)
      .join(""),
  ) +
  `<path d="M-20 17H20C21 19 22 22 22 25H-22C-22 22-21 19-20 17Z" fill="${collar}"/><path d="M-22 25H22C24 30 27 35 28 40H-28C-27 35-24 30-22 25Z" fill="${base}"/>` +
  on(base, `<rect x="-10" y="29" width="20" height="7" rx="3.5" fill="${plaque}"/>`);
/**
 * The flag on a pole bracketed to the right edge of the screen, as on a porch:
 * the pole leans up and in, and the flag hangs from its top.
 */
const porchFlag = (y: number, s: number, L: number) =>
  `<g transform="translate(400 ${y}) rotate(-32) scale(${-s} ${s}) translate(0 ${-L})">${flag(CREAM, "#E8404A", "#3A5FCB", "#FFFFFF", "#E8C9A8", L)}</g>`;
const CREAM = "#FFF6E0";
const GOLD = "#FFD36E";

/** A desk calendar open at the 1st, its last page flying off. */
const deskCalendar = (page: string, band: string, ink: string) =>
  `<rect x="-32" y="-38" width="64" height="72" rx="6" fill="${page}"/>` +
  on(
    page,
    `<path d="M-32-32C-32-35.3-29.3-38-26-38H26C29.3-38 32-35.3 32-32V-20H-32Z" fill="${band}"/>` +
      `<path d="M-6-2L4-9V24M-8 24H14" stroke="${ink}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  ) +
  on(
    band,
    `<rect x="-18" y="-44" width="6" height="12" rx="3" fill="${ink}"/><rect x="12" y="-44" width="6" height="12" rx="3" fill="${ink}"/>` +
      `<path d="M-7-33V-27.5C-7-25.5-10.5-25.5-10.5-27.5M-4.5-25L-1.5-33L1.5-25M-3.4-28H0.4M4.5-25V-33L10-25V-33" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
const flyingPage = (page: string, band: string, ink: string) =>
  `<rect x="-20" y="-22" width="40" height="44" rx="4" fill="${page}"/>` +
  on(
    page,
    `<path d="M-20-18C-20-20.2-18.2-22-16-22H16C18.2-22 20-20.2 20-18V-11H-20Z" fill="${band}"/>` +
      `<path d="M-12-3C-11-7-3-7-3-2.5C-3 1-7 1.5-8 1.5C-7 1.5-2.5 2-2.5 6.5C-2.5 11-11 11.5-12.5 7M3-3L8-6.5V12" stroke="${ink}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
/** A party hat with dots and a pompom, its base at y 18. */
const partyHat = (f: string, dot: string, pom: string) =>
  `<path d="M-16 18L0-28L16 18Z" fill="${f}"/>` +
  on(
    f,
    `<circle cx="-4" cy="6" r="2.6" fill="${dot}"/><circle cx="5" cy="-6" r="2.4" fill="${dot}"/><circle cx="-1" cy="-16" r="2" fill="${dot}"/><circle cx="8" cy="12" r="2.6" fill="${dot}"/>`,
  ) +
  `<circle cx="0" cy="-30" r="5" fill="${pom}"/>`;
/** A party popper, mouth up, striped. */
const partyPopper = (f: string, band: string, mouth: string) =>
  `<path d="M-3 18H3L13-14H-13Z" fill="${f}"/>` +
  on(f, `<path d="M-9.3-2H9.3L7.4 4H-7.4ZM-5.6 10H5.6L4.3 14H-4.3Z" fill="${band}"/>`) +
  `<ellipse cy="-14" rx="13" ry="3.4" fill="${mouth}"/>`;
/** An alarm clock a minute before midnight, on its two feet. */
const alarmClock = (body: string, face: string, hands: string) =>
  `<path d="M-20 24L-28 38M20 24L28 38" stroke="${body}" stroke-width="6" stroke-linecap="round"/>` +
  `<path d="M-36-22C-40-40-22-48-14-38Z" fill="${body}"/><path d="M36-22C40-40 22-48 14-38Z" fill="${body}"/>` +
  `<rect x="-2.5" y="-46" width="5" height="12" fill="${body}"/><circle cy="-48" r="4.5" fill="${body}"/>` +
  `<circle r="34" fill="${body}"/>` +
  on(body, `<circle r="27" fill="${face}"/>`) +
  on(
    face,
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      .map((i) => {
        const a = (i * Math.PI) / 6;
        const r1 = i % 3 === 0 ? 18 : 21;
        return `<path d="M${n(Math.sin(a) * r1)} ${n(-Math.cos(a) * r1)}L${n(Math.sin(a) * 24)} ${n(-Math.cos(a) * 24)}" stroke="${hands}" stroke-width="${i % 3 === 0 ? 2.4 : 1.4}" stroke-linecap="round"/>`;
      })
      .join("") +
      `<path d="M0 0V-14" stroke="${hands}" stroke-width="3.6" stroke-linecap="round"/><path d="M0 0L-2.4-21" stroke="${hands}" stroke-width="2.4" stroke-linecap="round"/><circle r="3" fill="${hands}"/>`,
  );
/** A Celtic harp. */
const harp = (frame: string, strings: string) => {
  const lines = [-12, -5, 2, 9, 16]
    .map((x) => {
      const bottom = x >= 4 ? -30 + (70 * (30 - x)) / 26 : 40;
      const top = -40 + Math.abs(x - 4) * 0.12;
      return `<path d="M${x} ${n(top)}V${n(Math.min(40, bottom))}" stroke="${strings}" stroke-width="1.5"/>`;
    })
    .join("");
  return (
    lines +
    `<path d="M-22 42L-19-38" stroke="${frame}" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M-20-38C-6-52 10-32 26-38C31-40 35-35 31-31" stroke="${frame}" stroke-width="6" fill="none" stroke-linecap="round"/>` +
    `<path d="M30-30L4 42" stroke="${frame}" stroke-width="10" stroke-linecap="round"/><path d="M-26 44H8" stroke="${frame}" stroke-width="6" stroke-linecap="round"/>`
  );
};
/** A leprechaun, standing, holding up a gold coin. */
const leprechaun = (
  coat: string,
  skin: string,
  beard: string,
  dark: string,
  gold: string,
  legs: string,
) =>
  `<ellipse cx="-9" cy="38" rx="8" ry="3.8" fill="${dark}" stroke="${legs}" stroke-width="1.4"/><ellipse cx="9" cy="38" rx="8" ry="3.8" fill="${dark}" stroke="${legs}" stroke-width="1.4"/>` +
  `<rect x="-11" y="20" width="6" height="17" fill="${legs}"/><rect x="5" y="20" width="6" height="17" fill="${legs}"/>` +
  `<path d="M-12 2L-22 16M12 0L22-12" stroke="${coat}" stroke-width="6" stroke-linecap="round"/>` +
  `<circle cx="23" cy="-17" r="6" fill="${gold}"/>` +
  `<path d="M-15 24C-17 4-10-6 0-6C10-6 17 4 15 24Z" fill="${coat}"/>` +
  on(coat, `<rect x="-15" y="9" width="30" height="5" fill="${dark}"/>`) +
  on(
    dark,
    `<rect x="-4" y="8" width="8" height="7" fill="none" stroke="${gold}" stroke-width="1.8"/>`,
  ) +
  `<circle cx="0" cy="-16" r="10" fill="${skin}"/>` +
  on(coat, `<path d="M-10-17C-11-2-4 4 0 4C4 4 11-2 10-17C6-12-6-12-10-17Z" fill="${beard}"/>`) +
  on(
    skin,
    `<circle cx="-3.6" cy="-18" r="1.4" fill="${dark}"/><circle cx="3.6" cy="-18" r="1.4" fill="${dark}"/>`,
  ) +
  `<ellipse cx="0" cy="-25" rx="15" ry="3.6" fill="${coat}"/><path d="M-8-26L-7-42H7L8-26Z" fill="${coat}"/>` +
  on(coat, `<rect x="-7.6" y="-31" width="15.2" height="4" fill="${dark}"/>`) +
  on(
    dark,
    `<rect x="-2.4" y="-31.4" width="4.8" height="4.8" fill="none" stroke="${gold}" stroke-width="1.4"/>`,
  );
/** A kite with a shamrock on it, its string running out of the frame. */
const kite = (x: number, y: number, s: number, face: string, mark: string, tail: string) =>
  `<path d="M${x} ${y + 24 * s}C${x - 20} ${y + 70} ${x - 50} ${y + 120} ${x - 70} ${y + 220}" stroke="${tail}" stroke-width="1.2" fill="none"/>` +
  `<path d="M${x} ${y + 24 * s}C${x + 8} ${y + 40} ${x - 8} ${y + 52} ${x + 4} ${y + 66}" stroke="${face}" stroke-width="2" fill="none"/>` +
  [44, 58]
    .map(
      (d) =>
        `<path d="M${x - 4} ${y + d - 3}L${x + 4} ${y + d + 3}M${x + 4} ${y + d - 3}L${x - 4} ${y + d + 3}" stroke="${face}" stroke-width="2.4" stroke-linecap="round"/>`,
    )
    .join("") +
  at(
    x,
    y,
    s,
    `<path d="M0-24L16 0L0 24L-16 0Z" fill="${face}"/>` +
      on(
        face,
        `<path d="M0-24V24M-16 0H16" stroke="${tail}" stroke-width="1"/>` +
          at(0, -2, 0.42, shamrock(mark)),
      ),
  );
/** A fireplace with stockings hung on the mantel and a fire lit. */
const fireplace = (
  stone: string,
  wood: string,
  hearth: string,
  flame: string,
  core: string,
  garland: string,
  berry: string,
  socks: [string, string, string],
  cuffs: [string, string, string],
) =>
  `<rect x="-52" y="-26" width="104" height="66" fill="${stone}"/>` +
  on(stone, `<path d="M-20 40V2C-20-8-10-14 0-14C10-14 20-8 20 2V40Z" fill="${hearth}"/>`) +
  on(
    hearth,
    `<path d="M-16 40L16 32M16 40L-16 32" stroke="${wood}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M-12 32C-14 20-4 16-4 4C2 12 6 8 6 0C14 12 14 24 12 32Z" fill="${flame}"/>` +
      on(flame, `<path d="M-6 32C-6 24 0 22 0 14C4 20 8 24 6 32Z" fill="${core}"/>`),
  ) +
  `<rect x="-60" y="-34" width="120" height="9" rx="2" fill="${wood}"/>` +
  on(
    wood,
    `<path d="M-58-28Q-29-18 0-28Q29-18 58-28" stroke="${garland}" stroke-width="4" fill="none"/>` +
      [-29, 0, 29].map((x) => `<circle cx="${x}" cy="-23" r="2.4" fill="${berry}"/>`).join(""),
  ) +
  [-38, 38]
    .map((x, i) =>
      on(stone, at(x, -8, 0.62, stocking(socks[i * 2], cuffs[i * 2], undefined, "#FFFFFF"))),
    )
    .join("") +
  `<rect x="-50" y="-46" width="5" height="12" fill="${core}"/><rect x="45" y="-46" width="5" height="12" fill="${core}"/>` +
  `<path d="M-47.5-46C-49.5-50-47.5-53-47.5-55C-45.5-52-45.5-50-47.5-46ZM47.5-46C45.5-50 47.5-53 47.5-55C49.5-52 49.5-50 47.5-46Z" fill="#FFF6E0"/>`;
/** Santa's sack, full of gifts, tied at the neck. */
const santaSack = (sack: string, tie: string, gifts: [string, string, string][]) =>
  gifts
    .map(([box, rib, bow], i) =>
      at([-12, 8, -2][i], [-34, -38, -46][i], 0.5, gift(box, rib, bow), [-14, 12, 0][i]),
    )
    .join("") +
  `<path d="M-30 30C-40 6-28-14-10-20L-6-26H6L10-20C28-14 40 6 30 30C20 38-20 38-30 30Z" fill="${sack}"/><path d="M-10-30L-6-24H6L10-30Z" fill="${sack}"/>` +
  on(
    sack,
    `<path d="M-9-21H9" stroke="${tie}" stroke-width="4" stroke-linecap="round"/><path d="M4-21C10-16 12-10 8-6" stroke="${tie}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  );
/** A cottage on a snowy night: lit windows, a wreath on the door, smoke rising. */
const cottage = (
  wall: string,
  roof: string,
  snow: string,
  lit: string,
  door: string,
  wreathColor: string,
  smoke: string,
) =>
  `<path d="M20-28V-62H30V-28Z" fill="${wall}"/>` +
  `<path d="M24-68C18-76 30-80 24-90M28-70C34-80 24-84 32-96" stroke="${smoke}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` +
  `<rect x="-36" y="-14" width="72" height="50" fill="${wall}"/>` +
  `<path d="M-46-12L0-54L46-12Z" fill="${roof}"/>` +
  on(
    wall,
    `<rect x="-28" y="-2" width="16" height="14" rx="1" fill="${lit}"/><rect x="12" y="-2" width="16" height="14" rx="1" fill="${lit}"/>` +
      `<path d="M-8 36V12C-8 8-4 6 0 6C4 6 8 8 8 12V36Z" fill="${door}"/>`,
  ) +
  on(
    door,
    `<circle cx="0" cy="18" r="5" fill="none" stroke="${wreathColor}" stroke-width="2.6"/>`,
  ) +
  on(lit, `<path d="M-20-2V12M-28 5H-12M20-2V12M12 5H28" stroke="${wall}" stroke-width="1.6"/>`) +
  `<path d="M-54 40C-30 30 30 30 54 40Z" fill="${snow}"/>`;
/** A toolbox with a hard hat resting on it and a wrench beside. */
const toolbox = (box: string, line: string) =>
  `<path d="M-14-16V-22H14V-16" stroke="${box}" stroke-width="4" fill="none"/>` +
  `<rect x="-34" y="-16" width="68" height="40" rx="4" fill="${box}"/>` +
  on(
    box,
    `<path d="M-34-4H34" stroke="${line}" stroke-width="2"/><rect x="-6" y="-8" width="12" height="7" rx="1.5" fill="${line}"/>`,
  );
/** A campfire: crossed logs, flames, sparks. */
const campfire = (wood: string, flame: string, core: string) =>
  `<path d="M-26 20L22 6M26 20L-22 6" stroke="${wood}" stroke-width="8" stroke-linecap="round"/>` +
  `<path d="M-16 12C-20-6-4-12-6-30C4-20 8-26 6-40C20-22 22-4 16 12Z" fill="${flame}"/>` +
  on(flame, `<path d="M-6 12C-8 0 2-4 0-16C8-6 10 2 6 12Z" fill="${core}"/>`) +
  `<circle cx="-12" cy="-44" r="1.8" fill="${flame}"/><circle cx="10" cy="-54" r="1.4" fill="${flame}"/><circle cx="2" cy="-64" r="1.2" fill="${flame}"/>`;

const NAVY = "#2A1F5C";
const PINK = "#FF8A94";
const MINT = "#9FE3C8";
// A deeper gold than GOLD, so cream and navy read on it.
const FOIL = "#F0B240";
// Each digit as one stroke in a 24 by 40 box centered on 0, so any year
// fills the same four spots.
const DIGITS: Record<string, string> = {
  "0": "M0-20C9-20 12-10 12 0C12 10 9 20 0 20C-9 20-12 10-12 0C-12-10-9-20 0-20Z",
  "1": "M-6-12L3-20V19",
  "2": "M-11-10C-11-22 11-22 11-10C11-1-11 8-11 19H11",
  "3": "M-10-15C-4-23 11-21 10-10C9-3 2-1-2-1C4-1 12 2 11 11C10 22-6 22-11 14",
  "4": "M5 19V-20L-12 7H12",
  "5": "M10-19H-8L-10-2C-4-6 11-6 11 6C11 20-6 22-11 13",
  "6": "M8-18C-4-22-12-10-11 4C-10 16-6 20 0 20C7 20 11 15 11 7C11-1 6-4 0-4C-6-4-10 0-11 4",
  "7": "M-11-19H11L-3 19",
  "8": "M0-1C-8-1-10-6-10-11C-10-17-6-20 0-20C6-20 10-17 10-11C10-6 8-1 0-1C-9-1-12 4-12 10C-12 16-7 20 0 20C7 20 12 16 12 10C12 4 9-1 0-1Z",
  "9": "M-8 18C4 22 12 10 11-4C10-16 6-20 0-20C-7-20-11-15-11-7C-11 1-6 4 0 4C6 4 10 0 11-4",
};
// New Year (owner, 2026-12-20): the year in big gold numerals or a clock tower
// striking midnight on the 1st; a year counter rolling over or a clock a minute
// before midnight with the new year at its 12 on the Eve. Their fireworks go off
// by day too. Each reads the year, so none goes stale.
const fourDigits = (year: number) => String(year).padStart(4, "0").slice(-4);
const glyph = (d: string, x: number, y: number, s: number, f: string, w: number) =>
  at(
    x,
    y,
    s,
    `<path d="${DIGITS[d]}" stroke="${f}" stroke-width="${n(w / s)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
/** Digits in a row centered on x, y. */
const digitRow = (text: string, x: number, y: number, s: number, f: string, w: number) =>
  text
    .split("")
    .map((d, i) => glyph(d, x + (i - (text.length - 1) / 2) * 30 * s, y, s, f, w))
    .join("");

/** A year counter rolling over: each digit that changes rolls in from above as the old one slides out below. */
const rollover = (year: number) => {
  const from = fourDigits(year);
  const to = fourDigits(year + 1);
  const xs = [262, 298, 334, 370];
  const tiles = xs
    .map((x) => `<rect x="${x - 16}" y="214" width="32" height="66" rx="4" fill="${CREAM}"/>`)
    .join("");
  const digits = xs
    .map((x, i) =>
      from[i] === to[i]
        ? glyph(to[i]!, x, 247, 0.62, NAVY, 3.6)
        : glyph(to[i]!, x, 238, 0.62, NAVY, 3.6) + glyph(from[i]!, x, 270, 0.62, NAVY, 3.6),
    )
    .join("");
  return (
    firework(262, 172, 16, PINK, CREAM, 16) +
    firework(374, 166, 13, MINT, CREAM, 16) +
    ground(316, 330, 62) +
    `<rect x="268" y="300" width="10" height="26" fill="#C98A55"/><rect x="354" y="300" width="10" height="26" fill="#C98A55"/>` +
    on(FOIL, `<rect x="242" y="220" width="146" height="54" fill="${NAVY}"/>`) +
    on(NAVY, tiles) +
    on(CREAM, digits) +
    // The housing, its window cut out, hides each digit's part outside it.
    `<path d="M236 210Q236 202 244 202H384Q392 202 392 210V294Q392 302 384 302H244Q236 302 236 294ZM244 222V272H386V222Z" fill="${FOIL}" fill-rule="evenodd"/>` +
    on(
      FOIL,
      `<path d="M364 284L370 291L376 284M364 290L370 297L376 290" stroke="${NAVY}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<circle cx="248" cy="212" r="2.4" fill="${CREAM}"/><circle cx="380" cy="212" r="2.4" fill="${CREAM}"/><circle cx="248" cy="292" r="2.4" fill="${CREAM}"/>`,
    )
  );
};

/** A clock a minute before midnight, the new year where its 12 would be. */
const midnightClock = (year: number) => {
  const ticks = Array.from({ length: 11 }, (_, k) => {
    const i = k + 1;
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const r0 = i % 3 === 0 ? 40 : 44;
    return `<path d="M${n(318 + Math.cos(a) * r0)} ${n(250 + Math.sin(a) * r0)}L${n(318 + Math.cos(a) * 50)} ${n(250 + Math.sin(a) * 50)}" stroke="${NAVY}" stroke-width="${i % 3 === 0 ? 3.4 : 2.2}" stroke-linecap="round"/>`;
  }).join("");
  const hand = (deg: number, len: number, w: number) => {
    const a = (deg * Math.PI) / 180 - Math.PI / 2;
    return `<path d="M318 250L${n(318 + Math.cos(a) * len)} ${n(250 + Math.sin(a) * len)}" stroke="${NAVY}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  return (
    firework(258, 176, 15, PINK, CREAM, 16) +
    firework(380, 174, 12, MINT, CREAM, 14) +
    ground(318, 330, 46) +
    `<path d="M290 304L280 326H296L302 306ZM346 304L356 326H340L334 306Z" fill="${FOIL}"/>` +
    `<circle cx="318" cy="250" r="64" fill="${FOIL}"/>` +
    on(FOIL, `<circle cx="318" cy="250" r="56" fill="${CREAM}"/>`) +
    on(
      CREAM,
      ticks +
        digitRow(fourDigits(year + 1), 318, 210, 0.36, PINK, 2.8) +
        hand(-6, 25, 2.6) +
        hand(-0.5, 17, 4.2) +
        `<circle cx="318" cy="250" r="4.4" fill="${PINK}"/>`,
    ) +
    `<circle cx="318" cy="182" r="6" fill="${FOIL}"/>`
  );
};

/** A tall clock tower striking midnight, fireworks bursting around it. */
const clockTower = () => {
  const stone = "#E0B878";
  const shade = "#B08848";
  const windows = Array.from({ length: 7 }, (_, row) =>
    [308, 323]
      .map(
        (x) => `<rect x="${x}" y="${232 + row * 12}" width="5" height="7" rx="1" fill="${shade}"/>`,
      )
      .join(""),
  ).join("");
  return (
    firework(266, 214, 20, PINK, CREAM, 16) +
    firework(370, 206, 17, MINT, CREAM, 16) +
    firework(360, 160, 11, GOLD, CREAM, 16) +
    firework(274, 164, 10, CREAM, CREAM, 16) +
    ground(318, 330, 34) +
    `<rect x="294" y="314" width="48" height="12" fill="${shade}"/>` +
    `<rect x="302" y="226" width="32" height="88" fill="${stone}"/>` +
    on(stone, windows) +
    `<rect x="298" y="190" width="40" height="38" fill="${stone}"/>` +
    on(stone, `<circle cx="318" cy="209" r="14" fill="${CREAM}"/>`) +
    on(
      CREAM,
      `<path d="M318 209V198M318 209V201" stroke="${NAVY}" stroke-width="2.4" stroke-linecap="round"/><circle cx="318" cy="209" r="2" fill="${NAVY}"/>`,
    ) +
    `<rect x="296" y="186" width="44" height="6" fill="${shade}"/>` +
    `<rect x="303" y="172" width="30" height="15" fill="${stone}"/>` +
    on(
      stone,
      `<path d="M309 186V179Q309 176 312 176Q315 176 315 179V186ZM321 186V179Q321 176 324 176Q327 176 327 179V186Z" fill="${shade}"/>`,
    ) +
    `<path d="M301 173L318 146L335 173Z" fill="${shade}"/>` +
    `<path d="M318 148V141" stroke="${GOLD}" stroke-width="2.4" stroke-linecap="round"/>`
  );
};

/** The year in big gold numerals standing on the ground, fireworks bursting over it. */
const bigYear = (year: number) =>
  firework(258, 186, 18, PINK, CREAM, 16) +
  firework(318, 166, 14, MINT, CREAM, 16) +
  firework(374, 184, 17, CREAM, CREAM, 16) +
  ground(318, 318, 66) +
  fourDigits(year)
    .split("")
    .map(
      (d, i) =>
        glyph(d, 264 + i * 36, 272, 1.05, FOIL, 9) +
        on(
          FOIL,
          at(
            264 + i * 36 - 1.4,
            272 - 1.4,
            1.05,
            `<path d="${DIGITS[d]}" stroke="${CREAM}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`,
          ),
        ),
    )
    .join("");

/** A drawing for `night` or day, the moon at `age`, in the calendar `year`. */
type Draw = (night: boolean, age: number, year: number) => string;

/** A second drawing for each day, so Home deals one or the other as it opens. */
const HOME_MORE: Partial<Record<HolidayArt, Draw>> = {
  new_years_day: () => clockTower(),
  new_years_eve: (_night, _age, year) => midnightClock(year),
  valentines_day: () =>
    at(314, 252, 1.6, envelope(CREAM, "#E8608A", "#D8305E"), -8) +
    at(258, 186, 0.55, heart("#FFC2D6")) +
    at(368, 184, 0.42, heart(GOLD)) +
    at(372, 306, 0.36, heart("#FFC2D6")),
  st_patricks_day: () =>
    ground(306, 330, 44) +
    at(306, 270, 1.45, leprechaun("#8EE0A8", "#F6D2B0", "#C8501A", "#1E2A22", GOLD, CREAM)) +
    coin(358, 322, GOLD, "#2E2A26") +
    coin(370, 316, GOLD, "#2E2A26") +
    coin(364, 326, GOLD, "#2E2A26") +
    at(258, 196, 0.6, shamrock(CREAM), -16) +
    at(372, 196, 0.5, shamrock("#C8F0D4"), 16),
  // Butterflies are out by day only.
  spring: (night) =>
    ground(310, 324, 52) +
    at(290, 268, 1.2, tulip("#FFD3E6", "#C8F5D6")) +
    at(318, 260, 1.35, tulip(GOLD, "#C8F5D6")) +
    at(346, 270, 1.15, tulip("#FFB6D3", "#C8F5D6")) +
    (night
      ? ""
      : at(262, 186, 0.9, butterfly(GOLD, CREAM)) + at(372, 178, 0.6, butterfly("#FFD3E6", CREAM))),
  easter: () =>
    ground(312, 326, 52) +
    at(298, 284, 0.9, egg("#FFE7A0", "#D0558E", "#3E8FC0"), -14) +
    at(326, 280, 0.9, egg("#BFE7FF", "#7A52C0", "#D0558E"), 12) +
    at(312, 300, 1.3, basket("#F0D2AE", "#9A6A3A")) +
    at(368, 300, 1, chick(GOLD, "#F08A2A", "#3A2450")),
  summer: (night, age) =>
    night
      ? moon(352, 180, 20, "#FFF3D6", "#D2B880", age) +
        glow(300, 290, 46, GOLD, 0.22) +
        ground(300, 322, 44) +
        at(300, 300, 1.25, campfire("#F2D2B0", "#FFE6B0", "#E8701A")) +
        [
          [252, 210],
          [372, 262],
          [256, 310],
        ]
          .map(
            ([x, y]) =>
              glow(x, y, 7, GOLD, 0.35) + `<circle cx="${x}" cy="${y}" r="2.4" fill="${GOLD}"/>`,
          )
          .join("")
      : at(300, 262, 1.5, iceCream("#F0C88A", "#B07A3A", ["#FFC2D6", CREAM], "#E8404A"), 8) +
        `<circle cx="364" cy="176" r="18" fill="${GOLD}"/>` +
        at(372, 290, 0.8, beachBall(CREAM, "#FF8A6A", "#6EC6F0"), 18),
  independence_day: (night) =>
    (night
      ? firework(270, 180, 26, "#FF8A94", CREAM) + firework(362, 200, 22, "#A8CBFF", CREAM, 16)
      : star5(258, 182, 7, "#FF8A94") + star5(370, 176, 6, "#A8CBFF") + star5(372, 300, 5, CREAM)) +
    at(312, 280, 1.5, topHat(CREAM, "#E8404A", "#3A5FCB", "#FFFFFF", "#A8CBFF"), -6),
  labor_day: () =>
    ground(316, 330, 46) +
    at(316, 288, 1.35, grill("#F0D2AE", CREAM, CREAM)) +
    star4(256, 200, 5, CREAM) +
    star4(374, 214, 4, CREAM),
  fall: () =>
    at(300, 250, 1.6, acorn("#FFF0D0", "#FFC27A"), -12) +
    at(350, 286, 1.2, acorn("#FFF0D0", "#FFD39A"), 16) +
    at(276, 190, 1.1, oak("#FFB86B", "#8E3414"), 30) +
    at(368, 190, 0.8, maple("#FFC8A0", "#8E3414"), -20) +
    at(250, 300, 0.7, oak("#F2D07A", "#946414"), -40),
  halloween: (night, age) =>
    night
      ? moon(344, 192, 24, "#FFE6B0", "#C8964E", age) +
        ground(296, 326, 50) +
        at(296, 304, 1.5, witchHat("#B9A2E8", "#4A2A7A", GOLD), -4) +
        at(262, 180, 0.7, bat("#FFE6B0"), -8) +
        at(376, 250, 0.5, bat("#FFE6B0"), 14)
      : ground(310, 330, 44) +
        at(310, 296, 1.4, candyPail("#FF9A3C", "#4A2008", "#FFE6B0")) +
        at(256, 320, 1.1, candyCorn(CREAM, "#E8741A", "#F2B828"), -76) +
        at(366, 322, 1, candyCorn(CREAM, "#E8741A", "#F2B828"), 84) +
        spider(372, -10, 160, "#FFE6B0"),
  thanksgiving: () =>
    ground(318, 318, 72) +
    at(292, 286, 1.5, pie("#F2D2A8", "#D9A060", "#E0782A", "#F09650", CREAM, CREAM)) +
    at(258, 216, 1.1, wheat("#FFE0A0"), -16) +
    at(366, 210, 1, wheat("#FFE0A0"), 14),
  winter: () =>
    ground(310, 318, 40) +
    at(306, 284, 1.45, mug("#FFD0D6", "#D98894", "#7A4A2A", CREAM, CREAM)) +
    at(258, 186, 0.5, snowflake(CREAM)) +
    at(372, 196, 0.6, snowflake("#CDEBFF")) +
    at(374, 290, 0.36, snowflake(CREAM)),
  christmas_eve: (night) =>
    night
      ? at(
          314,
          284,
          1.2,
          cottage("#F0D2AE", "#FFFFFF", "#FFFFFF", "#D88A1A", "#7A3A1E", "#2F8A4E", CREAM),
        ) +
        star5(262, 170, 6, GOLD) +
        star4(372, 186, 4, CREAM) +
        star4(250, 236, 3.4, CREAM) +
        at(384, 240, 0.3, snowflake(CREAM))
      : ground(306, 330, 50) +
        at(
          300,
          296,
          1.25,
          santaSack("#E8C9A0", "#C8323A", [
            ["#D6E6FF", "#E8404A", CREAM],
            [CREAM, "#2F8A4E", "#8EE0A8"],
            ["#FFD0D6", "#C8323A", GOLD],
          ]),
        ) +
        at(366, 302, 1, candyCane(CREAM, "#E8404A"), 12) +
        star5(256, 176, 6, GOLD) +
        at(378, 188, 0.3, snowflake(CREAM)),
  christmas: () =>
    at(316, 236, 1.5, wreath("#8EE0A8", "#FF6B76", "#FFC2D6")) +
    [
      [252, 182, 0.3],
      [382, 300, 0.26],
    ]
      .map(([x, y, sc]) => at(x, y, sc, snowflake(CREAM)))
      .join(""),
  holidays: () =>
    ground(316, 318, 46) +
    at(
      316,
      266,
      1.3,
      snowGlobe("#8FB8E8", "#FFFFFF", "#1F6A3A", ["#E8404A", GOLD], GOLD, "#E8C9A8", "#B07A10"),
    ) +
    at(254, 188, 0.36, snowflake(CREAM)) +
    at(376, 180, 0.3, snowflake(CREAM)),
};

/** Home: the drawing beside the greeting, over the holiday's own colors. */
const HOME_ART: Record<HolidayArt, Draw> = {
  new_years_day: (_night, _age, year) => bigYear(year),
  valentines_day: () =>
    piercedHeart(334, 188, 1.1, "#FFC2D6", GOLD, "#9A1E48") +
    branch(232, 402, 322, "#F0D2AE", "#C8F0D4") +
    lovebirds(
      300,
      320,
      0.95,
      { body: CREAM, wing: "#E8608A", beak: GOLD, eye: "#3A1426", feet: GOLD },
      ["#FFD6E4", GOLD],
      CREAM,
    ) +
    star4(252, 178, 4.4, CREAM) +
    star4(378, 252, 3.6, CREAM),
  st_patricks_day: () =>
    ground(312, 328, 50) +
    at(312, 262, 1.4, harp(GOLD, CREAM)) +
    at(258, 306, 0.8, shamrock("#C8F0D4"), -12) +
    at(366, 194, 0.6, shamrock(CREAM), 16) +
    star4(254, 190, 5, CREAM),
  spring: () =>
    `<path d="M400 160C356 184 318 196 280 226C262 240 250 262 244 292" stroke="#E8C9A8" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M318 196C324 214 320 230 310 244" stroke="#E8C9A8" stroke-width="3.2" fill="none" stroke-linecap="round"/>` +
    at(346, 184, 1.25, blossom("#FFD3E6", "#C9861E")) +
    at(298, 212, 1.05, blossom(CREAM, "#C9861E")) +
    at(312, 252, 0.85, blossom("#FFD3E6", "#C9861E")) +
    at(262, 244, 0.95, blossom("#FFB6D3", "#C9861E")) +
    at(246, 296, 0.7, blossom(CREAM, "#C9861E")),
  easter: () =>
    ground(270, 306, 26) +
    at(270, 272, 1.05, bunny(CREAM, "#F0A0BE", "#3A2450")) +
    at(342, 216, 1.1, egg("#FFE7A0", "#D0558E", "#3E8FC0"), 10) +
    at(326, 300, 0.8, egg("#BFE7FF", "#7A52C0", "#D0558E"), -12) +
    at(374, 296, 0.55, tulip("#FFD6E8", "#C8F5D6")) +
    at(236, 316, 0.42, tulip(GOLD, "#C8F5D6")),
  summer: (night, age) =>
    night
      ? moon(318, 214, 28, "#FFF3D6", "#D2B880", age) +
        star4(258, 176, 5, CREAM) +
        star4(376, 288, 4, CREAM) +
        [
          [262, 262],
          [290, 296],
          [354, 276],
          [372, 236],
        ]
          .map(
            ([x, y]) =>
              glow(x, y, 7, GOLD, 0.35) + `<circle cx="${x}" cy="${y}" r="2.4" fill="${GOLD}"/>`,
          )
          .join("")
      : glow(318, 226, 52, GOLD, 0.2) +
        `<circle cx="318" cy="226" r="32" fill="${GOLD}"/>` +
        Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r = i % 2 ? 52 : 58;
          return `<path d="M${n(318 + Math.cos(a) * 42)} ${n(226 + Math.sin(a) * 42)}L${n(318 + Math.cos(a) * r)} ${n(226 + Math.sin(a) * r)}" stroke="${GOLD}" stroke-width="3.4" stroke-linecap="round"/>`;
        }).join("") +
        on(GOLD, at(318, 226, 1, shades("#5A3208"))) +
        at(254, 306, 1, beachBall(CREAM, "#FF8A6A", "#6EC6F0"), -20),
  independence_day: (night) =>
    night
      ? firework(292, 184, 30, "#FF8A94", CREAM) +
        firework(366, 170, 17, "#A8CBFF", CREAM, 14) +
        porchFlag(330, 1.1, 96)
      : porchFlag(326, 1.45, 108) + star5(252, 300, 6, "#FF8A94") + star5(262, 170, 5, "#A8CBFF"),
  labor_day: () =>
    ground(316, 332, 56) +
    at(316, 304, 1.25, toolbox("#FFC0A0", "#7A2E14")) +
    at(316, 262, 1.1, hardHat(GOLD, "#B8861E")) +
    `<g transform="translate(370 322) rotate(-20)"><rect x="-3" y="-20" width="6" height="30" rx="3" fill="${CREAM}"/><path d="M-9-30H-3V-22H3V-30H9V-18C9-14 6-12 3-12H-3C-6-12-9-14-9-18Z" fill="${CREAM}"/></g>` +
    star4(256, 190, 5, CREAM) +
    star4(372, 200, 4, CREAM),
  fall: () =>
    at(318, 212, 1.5, maple("#FFB86B", "#A8481A"), 18) +
    at(264, 272, 1.0, maple("#FFD37A", "#A05A16"), -30) +
    at(360, 292, 0.85, maple("#FFC8A0", "#8E3414"), 50) +
    at(298, 314, 0.6, oak("#F2D07A", "#946414"), -20),
  halloween: (night, age) =>
    (night
      ? moon(344, 192, 26, "#FFE6B0", "#C8964E", age) +
        at(290, 172, 0.8, bat("#FFE6B0"), -10) +
        at(370, 244, 0.6, bat("#FFE6B0"), 12) +
        at(268, 266, 1, ghost(CREAM, "#2A1440"), -8)
      : at(276, 292, 0.9, pumpkin("#FFB86B", "#C8641E", "#9FD87A"), -6) +
        at(372, 286, 0.7, pumpkin("#FFD39A", "#C8841E", "#9FD87A"), 8)) +
    spider(244, -10, 196, "#FFE6B0") +
    glow(334, 300, 34, "#FFB84A", 0.3) +
    at(334, 300, 1.05, jackOLantern("#FF9A3C", "#9FD87A", "#4A2008")),
  thanksgiving: () =>
    ground(312, 318, 46) +
    at(
      312,
      252,
      1.25,
      turkey(
        [GOLD, "#FFB86B", CREAM, "#FF9F7A"],
        ["#C8452A", "#8A4A1E", "#D9701A", "#7A3A16"],
        "#6A3416",
        "#F2D2A8",
        CREAM,
      ),
    ) +
    at(246, 296, 0.95, wheat("#FFE0A0"), -10) +
    at(372, 308, 0.62, pumpkin("#FF9A3C", "#B8561A", "#9FD87A")) +
    at(250, 178, 0.6, maple("#FFC36B", "#9A4A16"), -20) +
    at(376, 186, 0.55, oak("#F2B06A", "#8A4A16"), 30),
  winter: () =>
    at(342, 206, 1.35, snowflake(CREAM)) +
    ground(278, 330, 30) +
    at(278, 288, 1.1, snowman(CREAM, "#E8404A", "#F08A2A", "#1E2A3A", "#1E2A3A", CREAM)) +
    at(252, 194, 0.6, snowflake("#CDEBFF")) +
    at(370, 296, 0.6, snowflake(CREAM)) +
    star4(380, 248, 4, CREAM),
  christmas_eve: (night, age) =>
    night
      ? moon(320, 224, 48, "#FFF3D6", "#D2B880", age) +
        on("#FFF3D6", at(281, 232, 0.66, sleigh("#1E2A4A", "#D8303A"))) +
        star5(256, 172, 7, GOLD) +
        star4(374, 296, 4.4, CREAM) +
        star4(250, 300, 3.6, CREAM)
      : ground(316, 330, 62) +
        at(
          316,
          288,
          1.25,
          fireplace(
            "#F2DCC0",
            "#F0D2AE",
            "#3A1E14",
            "#FF8A2A",
            "#FFF0B0",
            "#2F8A4E",
            "#D8303A",
            ["#D8303A", "#2F8A4E", "#D8303A"],
            ["#2F8A4E", "#D8303A", "#2F8A4E"],
          ),
        ) +
        star5(256, 170, 6, GOLD) +
        at(380, 186, 0.3, snowflake(CREAM)),
  christmas: () =>
    ground(318, 324, 70) +
    at(318, 250, 1.3, tree("#8EE0A8", "#E8C9A8", GOLD, ["#C8323A", "#1F5FBF", "#B07E1E"])) +
    at(266, 318, 0.62, gift("#FFD0D6", "#C8323A", GOLD)) +
    at(370, 320, 0.55, gift("#D6E6FF", "#1F5FBF", CREAM), 6) +
    [
      [250, 176, 0.32],
      [380, 196, 0.26],
      [244, 236, 0.22],
      [386, 262, 0.3],
    ]
      .map(([x, y, s]) => at(x, y, s, snowflake(CREAM)))
      .join(""),
  new_years_eve: (_night, _age, year) => rollover(year),
  holidays: () =>
    ground(310, 318, 62) +
    at(318, 292, 1.35, gift("#FFD0D6", "#C8323A", GOLD)) +
    at(262, 304, 0.8, gift("#A8CBFF", CREAM), -6) +
    at(370, 284, 0.9, candyCane(CREAM, "#E8404A"), 12) +
    [
      [256, 196, 0.4],
      [340, 176, 0.3],
      [378, 222, 0.24],
    ]
      .map(([x, y, sc]) => at(x, y, sc, snowflake(CREAM)))
      .join(""),
  leap_day: () => "",
};

// The calm page's skies run from a pale noon to night, so each shape carries
// a dark edge where it is light and a light one where it is dark.
const INK = "#2A2440";
const PALE = "#F4F1E8";
const CORD = [INK, PALE] as const;

function luminance(hex: string): number {
  const linear = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}
const edgeFor = (color: string) => (luminance(color) > 0.3 ? INK : PALE);

/**
 * Edges every shape that stands on the sky in the tone opposite its own, and
 * lays every line over a halo of that tone, so each one reads on a pale noon,
 * a mid-tone dusk and a night alike. Details on a shape keep to its colors.
 */
function edgedForAnySky(svg: string): string {
  const keep: boolean[] = [false];
  return svg.replace(/<(\/?)(\w+)([^>]*?)(\/?)>/g, (tag, close, name, attrs, self) => {
    if (close) {
      if (name === "g") keep.pop();
      return tag;
    }
    if (name === "g") {
      if (!self) keep.push(keep[keep.length - 1] || /data-(on|either)=/.test(attrs));
      return tag;
    }
    if (keep[keep.length - 1] || attrs.includes('class="glow"')) return tag;
    const fill = attrs.match(/fill="(#[0-9A-Fa-f]{6})"/)?.[1];
    const stroke = attrs.match(/stroke="(#[0-9A-Fa-f]{6})"/)?.[1];
    if (fill && !stroke) {
      return `<${name}${attrs} stroke="${edgeFor(fill)}" stroke-width="1.4" stroke-linejoin="round"${self}>`;
    }
    if (stroke && !fill) {
      const width = Number(attrs.match(/stroke-width="([\d.]+)"/)?.[1] ?? 1);
      const halo = attrs
        .replace(`stroke="${stroke}"`, `stroke="${edgeFor(stroke)}"`)
        .replace(/stroke-width="[\d.]+"/, `stroke-width="${width + 2.4}"`);
      return either(`<${name}${halo}${self}>${tag}`);
    }
    return tag;
  });
}

/** A plane towing a banner that reads HAPPY NEW YEAR, its letters drawn as strokes. */
const GLYPHS: Record<string, [number, string]> = {
  H: [6, "M0 0V10M6 0V10M0 5H6"],
  A: [6, "M0 10L3 0L6 10M1.2 6.5H4.8"],
  P: [6, "M0 10V0H3.5C6.5 0 6.5 5.4 3.5 5.4H0"],
  Y: [6, "M0 0L3 5L6 0M3 5V10"],
  N: [6, "M0 10V0L6 10V0"],
  E: [5.5, "M5.5 0H0V10H5.5M0 5H4.5"],
  W: [8, "M0 0L2 10L4 3L6 10L8 0"],
  R: [6, "M0 10V0H3.5C6.5 0 6.5 5.4 3.5 5.4H0M3 5.4L6 10"],
};
const newYearBanner = (y: number, banner: string, ink: string) => {
  const words = "HAPPY NEW YEAR".split(" ");
  const gap = 3;
  const space = 8;
  const wide = (w: string) =>
    [...w].reduce((sum, c) => sum + GLYPHS[c][0], 0) + gap * (w.length - 1);
  const width = words.reduce((sum, w) => sum + wide(w), 0) + space * (words.length - 1);
  // The cloth runs from its notch (x 92 on average) to x 230; the words sit in its middle.
  let x = (92 + 230) / 2 - width / 2;
  const letters = words
    .map((w) => {
      const drawn = [...w]
        .map((c) => {
          const [cw, d] = GLYPHS[c];
          const g = `<path d="${d}" transform="translate(${x} ${y - 5})" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
          x += cw + gap;
          return g;
        })
        .join("");
      x += space - gap;
      return drawn;
    })
    .join("");
  return (
    `<path d="M230 ${y}H258" stroke="${INK}" stroke-width="1.2"/>` +
    `<path d="M80 ${y - 12}H230V${y + 12}H80L92 ${y}Z" fill="${banner}" stroke="${INK}" stroke-width="1.2"/>` +
    on(banner, letters) +
    at(276, y - 1, 1, jet("#5A6478"))
  );
};
// Things that fly by day stay out of the night sky, and snow never falls on a warm
// place (owner, 2026-12-14: nature makes sense).
/** The sun or moon the picture shows: its center and radius. */
type Disc = readonly [x: number, y: number, r: number];

/** Snow on the calm picture's sky, none of it over the sun or moon, where a flake reads as a mark on it. */
const calmFlakes = (places: readonly (readonly [number, number, number])[], disc: Disc | null) =>
  places
    .filter(
      ([x, y, s]) => !disc || Math.hypot(x - disc[0], y - disc[1]) > disc[2] + FLAKE_REACH * s + 4,
    )
    .map(([x, y, s]) => at(x, y, s, snowflake("#FFFFFF", "#4A6A8A")))
    .join("");
/** How far a flake's arms reach from its center, drawn at full size. */
const FLAKE_REACH = 22;

const CALM_ART: Record<HolidayId, (night: boolean, warm: boolean, disc: Disc | null) => string> = {
  new_years_day: (night) =>
    night
      ? firework(96, 396, 38, "#FFC24A", "#FFF6E0") +
        firework(216, 398, 26, "#7FE0C0", "#FFFFFF", 16) +
        firework(150, 452, 16, "#FF9AB4", "#FFF6E0", 14)
      : newYearBanner(391, "#F2C14A", "#2A1F5C") +
        confetti([
          [300, 430, 20, "#D8303A"],
          [330, 450, -30, "#2F66C8"],
          [60, 440, 40, "#228A52"],
          [354, 418, 10, "#D88A1A"],
        ]),
  valentines_day: () =>
    branch(196, 402, 452, "#7A5236", "#4E8A3E") +
    lovebirds(
      296,
      450,
      1.1,
      { body: "#E8406E", wing: "#B8204A", beak: "#F2A23A", eye: "#2A0A17", feet: "#8A4A16" },
      ["#D8305E", "#F06A96"],
      INK,
    ),
  st_patricks_day: (night) =>
    night
      ? ""
      : kite(110, 384, 1.25, "#2FA35E", "#FFFFFF", INK) +
        kite(300, 404, 0.9, "#F2C14A", "#1F8A4C", INK),
  spring: () =>
    (
      [
        [80, 380, 30],
        [150, 420, -20],
        [228, 392, 60],
        [296, 436, 10],
        [352, 400, -50],
        [190, 452, 40],
      ] as const
    )
      .map(
        ([x, y, r]) =>
          `<ellipse cx="${x}" cy="${y}" rx="5.4" ry="8.4" transform="rotate(${r} ${x} ${y})" fill="#F7A8C8" stroke="#A8406E" stroke-width="1.2"/>`,
      )
      .join(""),
  easter: (night) =>
    night
      ? ""
      : (
          [
            [72, 400, 1, "#F2B828"],
            [104, 380, 0.9, "#E8709E"],
            [92, 432, 0.8, "#5AB4E0"],
            [318, 392, 0.95, "#9C7AD8"],
            [346, 418, 0.8, "#6CBE58"],
          ] as const
        )
          .map(([x, y, sc, f]) => at(x, y, sc, balloon(f, INK)))
          .join(""),
  summer: (night) =>
    night
      ? ""
      : (
          [
            [96, 400, 1, "#F2A23A"],
            [300, 384, 0.8, "#4F86D9"],
            [222, 440, 0.65, "#E2416E"],
          ] as const
        )
          .map(([x, y, s, f]) => at(x, y, s, butterfly(f, INK)))
          .join(""),
  independence_day: (night) => {
    if (night) {
      return (
        firework(272, 388, 40, "#FF6B76", "#FFF6E0") +
        firework(116, 416, 30, "#8FB8FF", "#FFFFFF", 16) +
        firework(344, 446, 20, "#FF6B76", "#FFF6E0", 14)
      );
    }
    // Three jets fly over, trailing red, white and blue.
    return (["#D8303A", PALE, "#2F5FC0"] as const)
      .map((trail, i) => {
        const y = 382 + i * 22;
        const x = 300 - i * 18;
        return (
          `<path d="M-10 ${y + 10}Q${n(x * 0.5)} ${y + 4} ${x - 16} ${y}" stroke="${trail}" stroke-width="7" fill="none" stroke-linecap="round"/>` +
          at(x, y, 0.9, jet("#5A6478"), -4)
        );
      })
      .join("");
  },
  labor_day: (night) =>
    night
      ? ""
      : at(96, 398, 1.15, hotAirBalloon(["#C8323A", PALE], "#7A5236")) +
        at(292, 380, 0.8, hotAirBalloon(["#2A4A9A", PALE], "#7A5236")) +
        at(356, 432, 0.5, hotAirBalloon(["#E9A93A", "#C8323A"], "#7A5236")),
  fall: () =>
    (
      [
        [70, 384, 30, "#D9653A"],
        [150, 420, -40, "#D8941A"],
        [236, 396, 60, "#C8452A"],
        [310, 436, -10, "#E08A2E"],
        [360, 392, 20, "#B8402A"],
      ] as const
    )
      .map(([x, y, r, f]) => at(x, y, 0.8, maple(f, "#4A200A"), r))
      .join(""),
  halloween: (night) =>
    night
      ? at(118, 412, 1.25, silhouette(WITCH, "#1A0A2E", "#F2A25A"), -8) +
        (
          [
            [262, 384, 1],
            [312, 410, 0.75],
            [354, 380, 0.62],
          ] as const
        )
          .map(([x, y, s]) => at(x, y, s, bat("#1A0A2E", "#F2A25A")))
          .join("")
      : (
          [
            [96, 384, 1.1],
            [140, 402, 0.8],
            [286, 372, 0.9],
            [322, 394, 0.7],
          ] as const
        )
          .map(([x, y, sc]) => at(x, y, sc, crow("#241A30")))
          .join("") +
        at(210, 440, 0.6, maple("#D9653A", "#4A200A"), 40) +
        at(360, 452, 0.5, oak("#C8452A", "#4A200A"), -30),
  thanksgiving: () => {
    const colors = ["#C8452A", "#D8941A", "#B8602A", "#9A3A1E", "#E08A2E"];
    return (
      (
        [
          [44, 420, 20],
          [96, 446, -40],
          [150, 404, 70],
          [300, 452, -10],
          [356, 412, 50],
          [176, 458, 30],
        ] as const
      )
        .map(([x, y, r], i) =>
          i % 2
            ? at(x, y, 0.62, oak(colors[i % 5], "#4A200A"), r)
            : at(x, y, 0.6, maple(colors[i % 5], "#4A200A"), r),
        )
        .join("") +
      (
        [
          [272, 386],
          [255, 377],
          [238, 368],
          [221, 359],
          [255, 395],
          [238, 404],
        ] as const
      )
        .map(([x, y]) => goose(x, y, INK))
        .join("")
    );
  },
  winter: (_night, warm, disc) =>
    warm
      ? ""
      : calmFlakes(
          [
            [80, 384, 0.7],
            [170, 420, 0.5],
            [256, 396, 0.8],
            [330, 440, 0.55],
            [120, 454, 0.45],
          ],
          disc,
        ),
  christmas_eve: (night, warm, disc) =>
    night
      ? at(112, 400, 1, sleigh("#1E2A4A", "#E8303A"), -8) +
        star5(226, 352, 8, "#F2C14A", "#6A4A0A") +
        star5(168, 446, 5, "#F2C14A", "#6A4A0A")
      : glow(200, 398, 46, "#FFE9A8", 0.4) +
        `<path class="glow" d="M200 344L205 393L254 398L205 403L200 452L195 403L146 398L195 393Z" fill="#F2C14A" opacity="0.6"/>` +
        star5(200, 398, 22, "#F2C14A", "#6A4A0A") +
        (warm
          ? ""
          : calmFlakes(
              [
                [60, 372, 0.3],
                [118, 440, 0.24],
                [300, 376, 0.3],
                [352, 444, 0.26],
                [260, 456, 0.2],
              ],
              disc,
            )),
  christmas: (night, warm, disc) =>
    (night
      ? ""
      : at(110, 392, 1.2, cardinal("#C8202E", "#2A0A10"), -6) +
        at(176, 420, 0.9, cardinal("#C8202E", "#2A0A10"), 4)) +
    (warm
      ? ""
      : calmFlakes(
          [
            [300, 382, 0.6],
            [350, 438, 0.42],
            [252, 450, 0.34],
            [44, 446, 0.4],
          ],
          disc,
        )),
  new_years_eve: (night) =>
    night
      ? firework(262, 388, 42, "#FFC24A", "#FFF6E0") +
        firework(116, 422, 28, "#C9A2FF", "#FFFFFF", 16) +
        firework(340, 446, 20, "#FFC24A", "#FFF6E0", 14)
      : newYearBanner(372, "#F2C14A", "#2A1F5C") +
        (
          [
            [60, 420, 20, "#F2C14A"],
            [92, 446, -30, "#E8406E"],
            [130, 430, 50, "#FFFFFF"],
            [76, 470, 10, "#4A8AE8"],
            [164, 452, -60, "#F2C14A"],
            [296, 424, -20, "#FFFFFF"],
            [326, 408, 35, "#F2C14A"],
            [348, 444, -45, "#E8406E"],
            [312, 462, 15, "#4A8AE8"],
            [212, 470, 30, "#E8406E"],
          ] as const
        )
          .map(
            ([x, y, r, c]) =>
              `<rect x="${x - 6}" y="${y - 3.5}" width="12" height="7" rx="1.5" fill="${c}" stroke="${INK}" stroke-width="1.2" transform="rotate(${r} ${x} ${y})"/>`,
          )
          .join(""),
  leap_day: () => "",
};

const frame = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844">${inner}</svg>`;

/** The part of the frame Home's drawings keep to. */
export const HOME_ART_BOX = { x: 226, y: 140, width: 168, height: 200 } as const;

type Crop = readonly [x: number, y: number, width: number, height: number];

/**
 * Each of Home's drawings cut to its own edges inside `HOME_ART_BOX`, so it
 * fills the space Home gives it: by `art/drawing/day|night`.
 * `holiday-art.test.ts` keeps every crop holding its whole drawing, and tight.
 */
export const HOME_ART_CROPS: Readonly<Record<string, Crop>> = {
  "new_years_day/0/day": [240, 152, 154, 177],
  "new_years_day/0/night": [240, 152, 154, 177],
  "new_years_day/1/day": [246, 140, 144, 196],
  "new_years_day/1/night": [246, 140, 144, 196],
  "valentines_day/0/day": [228, 157, 166, 178],
  "valentines_day/0/night": [228, 157, 166, 178],
  "valentines_day/1/day": [247, 182, 133, 136],
  "valentines_day/1/night": [247, 182, 133, 136],
  "st_patricks_day/0/day": [238, 179, 143, 158],
  "st_patricks_day/0/night": [238, 179, 143, 158],
  "st_patricks_day/1/day": [243, 181, 142, 157],
  "st_patricks_day/1/night": [243, 181, 142, 157],
  "easter/0/day": [229, 189, 153, 146],
  "easter/0/night": [229, 189, 153, 146],
  "easter/1/day": [259, 243, 124, 93],
  "easter/1/night": [259, 243, 124, 93],
  "spring/0/day": [232, 156, 162, 152],
  "spring/0/night": [232, 156, 162, 152],
  "spring/1/day": [244, 170, 141, 164],
  "spring/1/night": [257, 237, 106, 97],
  "summer/0/day": [239, 171, 140, 150],
  "summer/0/night": [252, 170, 129, 134],
  "summer/1/day": [278, 157, 107, 160],
  "summer/1/night": [244, 151, 137, 186],
  "independence_day/0/day": [240, 164, 154, 165],
  "independence_day/0/night": [258, 155, 136, 178],
  "independence_day/1/day": [250, 169, 128, 136],
  "independence_day/1/night": [240, 158, 148, 138],
  "labor_day/0/day": [250, 184, 128, 156],
  "labor_day/0/night": [250, 184, 128, 156],
  "labor_day/1/day": [250, 194, 129, 145],
  "labor_day/1/night": [250, 194, 129, 145],
  "fall/0/day": [243, 179, 135, 149],
  "fall/0/night": [243, 179, 135, 149],
  "fall/1/day": [239, 169, 145, 144],
  "fall/1/night": [239, 169, 145, 144],
  "halloween/0/day": [230, 140, 160, 195],
  "halloween/0/night": [230, 140, 154, 195],
  "halloween/1/day": [242, 140, 144, 198],
  "halloween/1/night": [245, 157, 143, 178],
  "thanksgiving/0/day": [232, 164, 156, 163],
  "thanksgiving/0/night": [232, 164, 156, 163],
  "thanksgiving/1/day": [240, 177, 154, 153],
  "thanksgiving/1/night": [240, 177, 154, 153],
  "winter/0/day": [239, 176, 146, 160],
  "winter/0/night": [239, 176, 146, 160],
  "winter/1/day": [247, 174, 138, 151],
  "winter/1/night": [247, 174, 138, 151],
  "christmas_eve/0/day": [240, 163, 152, 177],
  "christmas_eve/0/night": [245, 155, 144, 150],
  "christmas_eve/1/day": [249, 169, 137, 171],
  "christmas_eve/1/night": [245, 163, 146, 170],
  "christmas/0/day": [238, 168, 155, 169],
  "christmas/0/night": [238, 168, 155, 169],
  "christmas/1/day": [245, 174, 143, 135],
  "christmas/1/night": [245, 174, 143, 135],
  "new_years_eve/0/day": [236, 153, 158, 187],
  "new_years_eve/0/night": [236, 153, 158, 187],
  "new_years_eve/1/day": [242, 161, 152, 177],
  "new_years_eve/1/night": [242, 161, 152, 177],
  "holidays/0/day": [244, 168, 144, 161],
  "holidays/0/night": [244, 168, 144, 161],
  "holidays/1/day": [246, 172, 137, 155],
  "holidays/1/night": [246, 172, 137, 155],
};

export const homeArtCropKey = (art: HolidayArt, drawing: number, night: boolean) =>
  `${art}/${drawing}/${night ? "night" : "day"}`;

// Bottom right: the drawing stands on the foot of its space, against the
// right edge the bell and the arrows keep.
const homeFrame = (inner: string, [x, y, width, height]: Crop) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" preserveAspectRatio="xMaxYMax meet">${inner}</svg>`;

/** How many drawings Home deals for a day. */
export function homeHolidayArtCount(art: HolidayArt): number {
  return HOME_MORE[art] ? 2 : 1;
}

/**
 * Home's drawing for a day, as a whole `<svg>`; null where a day has none.
 * `pick` chooses among the day's drawings (any number; it wraps), and
 * fireworks, moons, the sleigh and the witch show only at `night`. `age` is
 * the moon's (days since new, `moonAge`), full when left out, and `year` the
 * calendar year where the organization is, which New Year's drawings show.
 */
export function homeHolidayArt(
  art: HolidayArt,
  night = false,
  pick = 0,
  age: number = FULL,
  year: number = new Date().getFullYear(),
): string | null {
  // Santa's sleigh crosses a moon nearly full; on any other night Christmas Eve
  // keeps its snowy cottage.
  const sleighless = art === "christmas_eve" && night && moonLit(age) < 0.75;
  const drawings = (sleighless ? [1] : [0, 1]).filter(
    (index) => (index === 0 ? HOME_ART[art] : HOME_MORE[art]) !== undefined,
  );
  const index = drawings[Math.abs(Math.floor(pick)) % drawings.length]!;
  const inner = homeArtInner(art, index, night, age, year);
  const crop = HOME_ART_CROPS[homeArtCropKey(art, index, night)];
  return inner ? homeFrame(inner, crop ?? FULL_BOX) : null;
}

const FULL_BOX: Crop = [HOME_ART_BOX.x, HOME_ART_BOX.y, HOME_ART_BOX.width, HOME_ART_BOX.height];

/** One of Home's drawings, unframed: `drawing` 0 is the day's first, 1 its second. */
export function homeArtInner(
  art: HolidayArt,
  drawing: number,
  night = false,
  age: number = FULL,
  year: number = new Date().getFullYear(),
): string | null {
  const draw = drawing === 0 ? HOME_ART[art] : HOME_MORE[art];
  return draw ? draw(night, age, year) : null;
}

/**
 * A holiday's touch on the calm picture's open sky; null where it has none.
 * `warm` is a picture of a warm place, where no snow falls; `disc` its sun or
 * moon, which snow keeps clear of.
 */
export function calmHolidayArt(
  holiday: HolidayArt,
  night = false,
  warm = false,
  disc: Disc | null = null,
): string | null {
  // Late December wears Christmas's touch: cardinals by day, and snow.
  const inner = CALM_ART[holiday === "holidays" ? "christmas" : holiday](night, warm, disc);
  return inner ? frame(edgedForAnySky(inner)) : null;
}
