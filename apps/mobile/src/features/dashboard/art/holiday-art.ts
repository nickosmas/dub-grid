import type { HolidayArt, HolidayId } from "@dubgrid/domain";

// Every drawing sits in the calm picture's 390 x 844 frame. Home's keep to
// x 228-386, y 140-336, beside the greeting and hours, never under them. The
// calm page's keep to the open sky between the sentence (which ends at y 338)
// and the land (from about y 470).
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
    glow(x, y, r * 0.7, streak, 0.16) +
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
const fullMoon = (x: number, y: number, r: number, f: string, mark: string) =>
  glow(x, y, r * 1.4, f, 0.16) +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>` +
  on(
    f,
    `<circle cx="${n(x - r * 0.3)}" cy="${n(y - r * 0.22)}" r="${n(r * 0.17)}" fill="${mark}"/><circle cx="${n(x + r * 0.3)}" cy="${n(y + r * 0.3)}" r="${n(r * 0.12)}" fill="${mark}"/>`,
  );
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
const flute = (glass: string, wine: string) =>
  `<path d="M-9-34H9L6-6C5 0 3 2 0 2C-3 2-5 0-6-6Z" fill="${glass}"/>` +
  on(glass, `<path d="M-7.6-22H7.6L5.6-6C4.6-1 2.6 0 0 0C-2.6 0-4.6-1-5.6-6Z" fill="${wine}"/>`) +
  `<path d="M0 2V24M-9 26H9" stroke="${glass}" stroke-width="2.6" stroke-linecap="round"/>`;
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
const flag = (white: string, red: string, blue: string, star: string, pole: string) => {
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
    `<path d="M0-2V92" stroke="${pole}" stroke-width="2.6" stroke-linecap="round"/><circle cx="0" cy="-5" r="3.2" fill="${pole}"/>` +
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

const CREAM = "#FFF6E0";
const GOLD = "#FFD36E";

/** Home: the drawing beside the greeting, over the holiday's own colors. */
const HOME_ART: Record<HolidayArt, (night: boolean) => string> = {
  new_years_day: () =>
    streamer(246, 148, "#FFB4C4") +
    streamer(372, 144, GOLD) +
    `<circle cx="314" cy="236" r="30" fill="${CREAM}"/>` +
    on(
      CREAM,
      `<path d="M314 236V211" stroke="#3A2C8C" stroke-width="3" stroke-linecap="round"/><path d="M314 236V220" stroke="#3A2C8C" stroke-width="4.6" stroke-linecap="round"/><circle cx="314" cy="236" r="2.8" fill="#3A2C8C"/>` +
        [0, 90, 180, 270]
          .map(
            (r) =>
              `<path transform="rotate(${r} 314 236)" d="M314 209V213" stroke="#3A2C8C" stroke-width="2.4" stroke-linecap="round"/>`,
          )
          .join(""),
    ) +
    confetti([
      [272, 194, 20, GOLD],
      [340, 178, -30, "#9FE3C8"],
      [358, 230, 40, "#FFB4C4"],
      [268, 262, -15, CREAM],
      [352, 286, 25, GOLD],
      [262, 304, 60, "#9FE3C8"],
      [320, 300, -40, "#FFB4C4"],
      [292, 182, 0, CREAM],
    ]),
  valentines_day: () =>
    piercedHeart(334, 188, 1.1, "#FFC2D6", GOLD, "#9A1E48") +
    branch(232, 386, 322, "#F0D2AE", "#C8F0D4") +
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
    at(292, 204, 1.25, leprechaunHat("#C8F0D4", "#1F5A34", GOLD), -10) +
    at(350, 296, 1.05, potOfGold("#2E2A26", GOLD, CREAM)) +
    coin(320, 316, GOLD, "#2E2A26") +
    coin(308, 324, GOLD, "#2E2A26") +
    coin(324, 327, GOLD, "#2E2A26") +
    at(250, 270, 0.85, shamrock(CREAM), -16) +
    at(372, 186, 0.7, shamrock("#C8F0D4"), 14),
  spring: () =>
    `<path d="M388 166C350 186 318 196 280 226C262 240 250 262 244 292" stroke="#E8C9A8" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M318 196C324 214 320 230 310 244" stroke="#E8C9A8" stroke-width="3.2" fill="none" stroke-linecap="round"/>` +
    at(346, 184, 1.25, blossom("#FFD3E6", "#C9861E")) +
    at(298, 212, 1.05, blossom(CREAM, "#C9861E")) +
    at(312, 252, 0.85, blossom("#FFD3E6", "#C9861E")) +
    at(262, 244, 0.95, blossom("#FFB6D3", "#C9861E")) +
    at(246, 296, 0.7, blossom(CREAM, "#C9861E")),
  easter: () =>
    at(270, 272, 1.05, bunny(CREAM, "#F0A0BE", "#3A2450")) +
    at(342, 216, 1.1, egg("#FFE7A0", "#D0558E", "#3E8FC0"), 10) +
    at(326, 300, 0.8, egg("#BFE7FF", "#7A52C0", "#D0558E"), -12) +
    at(374, 296, 0.55, tulip("#FFD6E8", "#C8F5D6")) +
    at(236, 316, 0.42, tulip(GOLD, "#C8F5D6")),
  summer: (night) =>
    night
      ? fullMoon(318, 214, 28, "#FFF3D6", "#D2B880") +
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
      ? firework(326, 196, 34, "#FF8A94", CREAM) +
        firework(370, 262, 18, "#A8CBFF", CREAM, 14) +
        at(246, 234, 0.95, flag(CREAM, "#E8404A", "#3A5FCB", "#FFFFFF", "#E8C9A8"))
      : at(268, 186, 1.4, flag(CREAM, "#E8404A", "#3A5FCB", "#FFFFFF", "#E8C9A8")) +
        star5(256, 314, 6, "#FF8A94") +
        star5(372, 300, 5, CREAM) +
        star5(366, 172, 5, "#A8CBFF"),
  labor_day: () =>
    pennants(230, 392, 150, 22, ["#FFC8CE", CREAM, "#D6E6FF", "#FFC8CE", CREAM, "#D6E6FF"], CREAM) +
    `<g transform="translate(318 262) rotate(-40)"><rect x="-4" y="-34" width="8" height="58" rx="3" fill="#F0D2AE"/><rect x="-16" y="-46" width="32" height="14" rx="3" fill="${CREAM}"/></g>` +
    `<g transform="translate(318 262) rotate(40)"><rect x="-4" y="-22" width="8" height="48" rx="3" fill="${CREAM}"/><path d="M-13-48H-5V-38H5V-48H13V-32C13-27 9-24 4-24H-4C-9-24-13-27-13-32Z" fill="${CREAM}"/></g>`,
  fall: () =>
    at(318, 212, 1.5, maple("#FFB86B", "#A8481A"), 18) +
    at(264, 272, 1.0, maple("#FFD37A", "#A05A16"), -30) +
    at(360, 292, 0.85, maple("#FFC8A0", "#8E3414"), 50) +
    at(298, 314, 0.6, oak("#F2D07A", "#946414"), -20),
  halloween: (night) =>
    (night
      ? fullMoon(344, 192, 26, "#FFE6B0", "#C8964E") +
        at(290, 172, 0.8, bat("#FFE6B0"), -10) +
        at(370, 244, 0.6, bat("#FFE6B0"), 12) +
        at(268, 266, 1, ghost(CREAM, "#2A1440"), -8)
      : at(276, 292, 0.9, pumpkin("#FFB86B", "#C8641E", "#9FD87A"), -6) +
        at(372, 286, 0.7, pumpkin("#FFD39A", "#C8841E", "#9FD87A"), 8)) +
    spider(244, 140, 196, "#FFE6B0") +
    glow(334, 300, 34, "#FFB84A", 0.3) +
    at(334, 300, 1.05, jackOLantern("#FF9A3C", "#9FD87A", "#4A2008")),
  thanksgiving: () =>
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
    at(278, 288, 1.1, snowman(CREAM, "#E8404A", "#F08A2A", "#1E2A3A", "#1E2A3A", CREAM)) +
    at(252, 194, 0.6, snowflake("#CDEBFF")) +
    at(370, 296, 0.6, snowflake(CREAM)) +
    star4(380, 248, 4, CREAM),
  christmas_eve: (night) =>
    night
      ? fullMoon(320, 224, 48, "#FFF3D6", "#D2B880") +
        on("#FFF3D6", at(281, 232, 0.66, sleigh("#1E2A4A", "#D8303A"))) +
        star5(256, 172, 7, GOLD) +
        star4(374, 296, 4.4, CREAM) +
        star4(250, 300, 3.6, CREAM)
      : `<path d="M232 190Q310 222 388 190" stroke="#8EE0A8" stroke-width="6" fill="none" stroke-linecap="round"/>` +
        at(272, 236, 1.5, stocking("#E8404A", CREAM, CREAM), -4) +
        at(342, 240, 1.35, stocking("#C8F0D4", CREAM, undefined, "#2F8A4E"), 5) +
        star5(256, 312, 6, GOLD),
  christmas: () =>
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
  new_years_eve: (night) =>
    (night
      ? firework(266, 190, 28, GOLD, CREAM) + firework(366, 204, 18, "#FFB4C4", CREAM, 14)
      : streamer(244, 150, GOLD) + streamer(370, 152, "#FFB4C4") + star4(270, 210, 6, GOLD)) +
    at(300, 288, 1.25, flute(CREAM, "#E8B23A"), -14) +
    at(334, 288, 1.25, flute(CREAM, "#E8B23A"), 14) +
    `<circle cx="316" cy="238" r="2.8" fill="${CREAM}"/><circle cx="322" cy="226" r="2.2" fill="${CREAM}"/><circle cx="312" cy="216" r="1.8" fill="${CREAM}"/>` +
    star4(318, 248, 7, GOLD),
  holidays: () =>
    lights(228, 392, 150, 14, ["#FFD0D6", GOLD, "#E0FFEA", "#D6E6FF"], CREAM, 7) +
    at(318, 264, 1.35, gift("#FFD0D6", "#C8323A", GOLD)) +
    at(262, 292, 0.8, gift("#A8CBFF", CREAM), -8) +
    at(366, 268, 0.9, candyCane(CREAM, "#E8404A"), 12) +
    star4(250, 232, 5, CREAM),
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

const CALM_ART: Record<HolidayId, (night: boolean) => string> = {
  new_years_day: () =>
    confetti([
      [60, 372, 20, "#D8303A"],
      [112, 402, -30, "#D88A1A"],
      [168, 380, 40, "#228A52"],
      [214, 416, -15, "#2F66C8"],
      [262, 388, 25, "#D8303A"],
      [312, 422, 60, "#D88A1A"],
      [352, 384, -40, "#228A52"],
      [94, 442, 10, "#2F66C8"],
      [236, 454, 0, "#D88A1A"],
      [330, 458, 30, "#D8303A"],
    ]) +
    streamer(30, 352, "#9C6AD8") +
    streamer(286, 356, "#2F66C8"),
  valentines_day: () =>
    branch(196, 392, 452, "#7A5236", "#4E8A3E") +
    lovebirds(
      296,
      450,
      1.1,
      { body: "#E8406E", wing: "#B8204A", beak: "#F2A23A", eye: "#2A0A17", feet: "#8A4A16" },
      ["#D8305E", "#F06A96"],
      INK,
    ),
  st_patricks_day: () =>
    pennants(
      0,
      390,
      352,
      30,
      ["#1F8A4C", PALE, "#2FA35E", PALE, "#1F8A4C", PALE, "#2FA35E"],
      CORD,
      (i) => shamrock(i % 2 ? "#1F8A4C" : PALE),
    ),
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
  easter: () =>
    pennants(
      0,
      390,
      352,
      28,
      ["#F2B828", "#5AB4E0", "#E8709E", "#6CBE58", "#9C7AD8", "#F2B828", "#5AB4E0"],
      CORD,
      () => egg(PALE, "#7A52C0", "#C8305E"),
    ),
  summer: () =>
    (
      [
        [96, 400, 1, "#F2A23A"],
        [300, 384, 0.8, "#4F86D9"],
        [222, 440, 0.65, "#E2416E"],
      ] as const
    )
      .map(([x, y, s, f]) => at(x, y, s, butterfly(f, INK)))
      .join(""),
  independence_day: (night) =>
    night
      ? firework(272, 388, 40, "#FF6B76", "#FFF6E0") +
        firework(116, 416, 30, "#8FB8FF", "#FFFFFF", 16) +
        firework(344, 446, 20, "#FF6B76", "#FFF6E0", 14)
      : pennants(
          0,
          390,
          372,
          30,
          ["#D8303A", PALE, "#2F5FC0", "#D8303A", PALE, "#2F5FC0", "#D8303A"],
          CORD,
          (i) => (i % 3 === 2 ? star5(0, 0, 12, PALE) : ""),
        ),
  labor_day: () =>
    pennants(
      0,
      390,
      352,
      30,
      ["#C8323A", PALE, "#2A4A9A", "#C8323A", PALE, "#2A4A9A", "#C8323A"],
      CORD,
      (i) => (i % 3 === 1 ? star5(0, 0, 14, "#2A4A9A") : ""),
    ),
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
      : pennants(
          0,
          390,
          356,
          28,
          ["#E8741A", "#2A1A3A", "#E8741A", "#2A1A3A", "#E8741A", "#2A1A3A", "#E8741A"],
          CORD,
        ),
  thanksgiving: () => {
    const { point, path } = curve(0, 390, 350, 22);
    const colors = ["#C8452A", "#D8941A", "#B8602A", "#9A3A1E", "#E08A2E"];
    return (
      cordPath(path, CORD) +
      Array.from({ length: 9 }, (_, i) => {
        const [x, y] = point((i + 0.5) / 9);
        const f = colors[i % colors.length];
        return i % 2
          ? at(x, y + 14, 0.62, oak(f, "#4A200A"), 180 + (i % 3) * 8 - 8)
          : at(x, y + 16, 0.6, maple(f, "#4A200A"), 180 + (i % 3) * 10 - 10);
      }).join("") +
      (
        [
          [250, 434],
          [233, 425],
          [216, 416],
          [199, 407],
          [233, 443],
          [216, 452],
        ] as const
      )
        .map(([x, y]) => goose(x, y, INK))
        .join("")
    );
  },
  winter: () =>
    (
      [
        [80, 384, 0.7],
        [170, 420, 0.5],
        [256, 396, 0.8],
        [330, 440, 0.55],
        [120, 454, 0.45],
      ] as const
    )
      .map(([x, y, s]) => at(x, y, s, snowflake("#FFFFFF", "#4A6A8A")))
      .join(""),
  christmas_eve: (night) => {
    if (night) {
      return (
        at(112, 400, 1, sleigh("#1E2A4A", "#E8303A"), -8) +
        star5(300, 370, 8, "#F2C14A", "#6A4A0A") +
        star5(46, 440, 5, "#F2C14A", "#6A4A0A")
      );
    }
    const { point, path } = curve(0, 390, 350, 20);
    return (
      cordPath(path, CORD) +
      [0.14, 0.32, 0.5, 0.68, 0.86]
        .map((t, i) => {
          const [x, y] = point(t);
          return at(x, y + 22, 0.9, stocking(i % 2 ? "#2F8A4E" : "#D8303A", PALE), i % 2 ? 4 : -4);
        })
        .join("")
    );
  },
  christmas: () =>
    lights(0, 195, 348, 20, ["#E8404A", "#E9A93A", "#2F9A5E", "#4F86D9"], CORD, 6) +
    lights(195, 390, 348, 20, ["#4F86D9", "#E8404A", "#E9A93A", "#2F9A5E"], CORD, 6) +
    `<path d="M195 356V384" stroke="${INK}" stroke-width="1.2"/>` +
    at(195, 398, 1.1, bauble("#C8303A", "#C8A040", "#FFFFFF")) +
    at(195, 350, 0.9, holly("#1F7A3E", "#D8303A")) +
    (
      [
        [70, 420, 0.4],
        [300, 432, 0.5],
        [140, 456, 0.32],
        [352, 404, 0.3],
      ] as const
    )
      .map(([x, y, s]) => at(x, y, s, snowflake("#FFFFFF", "#4A6A8A")))
      .join(""),
  new_years_eve: (night) =>
    (night
      ? firework(262, 388, 42, "#FFC24A", "#FFF6E0") +
        firework(116, 422, 28, "#C9A2FF", "#FFFFFF", 16) +
        firework(340, 446, 20, "#FFC24A", "#FFF6E0", 14)
      : streamer(40, 352, "#D88A1A") +
        streamer(170, 356, "#9C6AD8") +
        streamer(320, 350, "#D88A1A")) +
    star4(196, 372, 6, "#F2C14A") +
    star4(56, 380, 5, "#F2C14A") +
    star4(214, 452, 4.4, "#F2C14A"),
  leap_day: () => "",
};

const frame = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844">${inner}</svg>`;

/**
 * Home's drawing for a day, as a whole `<svg>`; null where a day has none.
 * Fireworks show only at `night`.
 */
export function homeHolidayArt(art: HolidayArt, night = false): string | null {
  const inner = HOME_ART[art](night);
  return inner ? frame(inner) : null;
}

/** A holiday's touch on the calm picture's open sky; null where it has none. */
export function calmHolidayArt(holiday: HolidayId, night = false): string | null {
  const inner = CALM_ART[holiday](night);
  return inner ? frame(edgedForAnySky(inner)) : null;
}
