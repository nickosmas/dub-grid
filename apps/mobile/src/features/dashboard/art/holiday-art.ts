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
const burst = (x: number, y: number, r: number, f: string, rays = 14) =>
  glow(x, y, r * 0.55, f, 0.18) +
  Array.from({ length: rays }, (_, i) => {
    const a = (i / rays) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return `<path d="M${n(x + c * r * 0.3)} ${n(y + s * r * 0.3)}L${n(x + c * r)} ${n(y + s * r)}" stroke="${f}" stroke-width="2.4" stroke-linecap="round"/><circle cx="${n(x + c * r * 1.14)}" cy="${n(y + s * r * 1.14)}" r="2" fill="${f}"/>`;
  }).join("");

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
    [
      [-7, -18],
      [9, 2],
      [-12, 22],
      [6, 28],
      [18, 30],
      [-3, 8],
    ]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${balls[i % balls.length]}"/>`)
      .join(""),
  );
const reindeer = (f: string) =>
  `<path d="M0 0C6-2 12-2 16 0L19-6L21-6L19 1C17 4 12 5 8 5L6 12H4L4 5L-2 5L-4 12H-6L-4 4C-6 2-6 1 0 0Z" fill="${f}"/><path d="M19-6L16-12M19-6L23-11" stroke="${f}" stroke-width="1.6" stroke-linecap="round"/>`;
/** Santa's sleigh and three reindeer flying left to right, about 120 wide. */
const sleigh = (f: string) =>
  `<path d="M0 0H26C30 0 32-4 32-8L36-8C36 2 32 8 24 8H2C-2 8-4 6-4 2Z" fill="${f}"/><path d="M4-1V-10H22V-1Z" fill="${f}"/><circle cx="10" cy="-14" r="4.5" fill="${f}"/>` +
  `<path d="M-6 12H34" stroke="${f}" stroke-width="2" stroke-linecap="round"/><path d="M-4-2L-40-6M-40-6L-64-6M-64-6L-88-6" stroke="${f}" stroke-width="1.2"/>` +
  [-30, -54, -78].map((x) => at(x, -4, 1, reindeer(f))).join("");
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
const goose = (x: number, y: number, f: string) =>
  `<path d="M${n(x - 10)} ${n(y + 3)}Q${n(x - 5)} ${n(y - 4)} ${x} ${y}Q${n(x + 5)} ${n(y - 4)} ${n(x + 10)} ${n(y + 3)}" stroke="${f}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

const CREAM = "#FFF6E0";
const GOLD = "#FFD36E";

/** Home: the drawing beside the greeting, over the holiday's own colors. */
const HOME_ART: Record<HolidayArt, () => string> = {
  new_years_day: () =>
    streamer(246, 148, "#FFB4C4") +
    streamer(372, 144, GOLD) +
    `<circle cx="314" cy="236" r="30" fill="${CREAM}"/>` +
    on(
      CREAM,
      `<path d="M314 214V236L328 245" stroke="#3A2C8C" stroke-width="3.4" fill="none" stroke-linecap="round"/><circle cx="314" cy="236" r="2.6" fill="#3A2C8C"/>`,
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
    at(318, 214, 1.7, heart("#FFC2D6")) +
    at(266, 282, 0.95, heart(CREAM), -12) +
    at(358, 290, 0.8, heart("#FFD6E4"), 14) +
    `<path d="M256 252L376 190" stroke="${GOLD}" stroke-width="3.2" stroke-linecap="round"/><path d="M380 188L364 186L372 200Z" fill="${GOLD}"/>` +
    `<path d="M256 252L262 242M256 252L267 256M263 248L269 238M263 248L274 252" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round"/>`,
  st_patricks_day: () =>
    at(318, 214, 1.55, shamrock("#C8F0D4")) +
    at(262, 284, 0.9, shamrock("#8EE0A8"), -16) +
    at(358, 292, 0.75, shamrock(CREAM), 12) +
    `<circle cx="268" cy="194" r="10" fill="${GOLD}"/>` +
    on(GOLD, `<circle cx="268" cy="194" r="6" fill="none" stroke="#B07E1E" stroke-width="1.8"/>`),
  spring: () =>
    `<path d="M388 166C350 186 318 196 280 226C262 240 250 262 244 292" stroke="#E8C9A8" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M318 196C324 214 320 230 310 244" stroke="#E8C9A8" stroke-width="3.2" fill="none" stroke-linecap="round"/>` +
    at(346, 184, 1.25, blossom("#FFD3E6", "#C9861E")) +
    at(298, 212, 1.05, blossom(CREAM, "#C9861E")) +
    at(312, 252, 0.85, blossom("#FFD3E6", "#C9861E")) +
    at(262, 244, 0.95, blossom("#FFB6D3", "#C9861E")) +
    at(246, 296, 0.7, blossom(CREAM, "#C9861E")),
  easter: () =>
    at(330, 228, 1.35, egg("#FFE7A0", "#D0558E", "#3E8FC0"), 8) +
    at(274, 270, 1.05, egg("#BFE7FF", "#7A52C0", "#D0558E"), -12) +
    at(366, 288, 0.62, tulip("#FFD6E8", "#C8F5D6")) +
    at(248, 300, 0.5, tulip(GOLD, "#C8F5D6")),
  summer: () =>
    glow(318, 226, 52, GOLD, 0.2) +
    `<circle cx="318" cy="226" r="32" fill="${GOLD}"/>` +
    Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      const r = i % 2 ? 52 : 58;
      return `<path d="M${n(318 + Math.cos(a) * 42)} ${n(226 + Math.sin(a) * 42)}L${n(318 + Math.cos(a) * r)} ${n(226 + Math.sin(a) * r)}" stroke="${GOLD}" stroke-width="3.4" stroke-linecap="round"/>`;
    }).join(""),
  independence_day: () =>
    burst(318, 206, 34, CREAM) +
    burst(260, 276, 24, "#FF8A94", 12) +
    burst(360, 292, 20, "#A8CBFF", 12) +
    star5(256, 188, 7, CREAM) +
    star5(372, 222, 6, "#FF8A94"),
  labor_day: () =>
    pennants(230, 392, 150, 22, ["#FFC8CE", CREAM, "#D6E6FF", "#FFC8CE", CREAM, "#D6E6FF"], CREAM) +
    `<g transform="translate(318 262) rotate(-40)"><rect x="-4" y="-34" width="8" height="58" rx="3" fill="#F0D2AE"/><rect x="-16" y="-46" width="32" height="14" rx="3" fill="${CREAM}"/></g>` +
    `<g transform="translate(318 262) rotate(40)"><rect x="-4" y="-22" width="8" height="48" rx="3" fill="${CREAM}"/><path d="M-13-42A14 14 0 1 0 13-42L7-31H-7Z" fill="${CREAM}"/></g>`,
  fall: () =>
    at(318, 212, 1.5, maple("#FFB86B", "#A8481A"), 18) +
    at(264, 272, 1.0, maple("#FFD37A", "#A05A16"), -30) +
    at(360, 292, 0.85, maple("#FFC8A0", "#8E3414"), 50) +
    at(298, 314, 0.6, oak("#F2D07A", "#946414"), -20),
  halloween: () =>
    fullMoon(332, 206, 32, "#FFE6B0", "#C8964E") +
    at(260, 230, 1.15, bat("#FFE6B0")) +
    at(374, 262, 0.7, bat("#FFE6B0"), 10) +
    at(300, 292, 1.05, jackOLantern("#FF9A3C", "#9FD87A", "#4A2008")),
  thanksgiving: () =>
    at(254, 266, 1.15, wheat("#F2C86B"), -18) +
    at(270, 264, 1.15, wheat("#FFE0A0"), 6) +
    at(334, 276, 1.45, pumpkin("#FF9A3C", "#B8561A", "#9FD87A")) +
    at(372, 208, 0.75, oak("#F2B06A", "#8A4A16"), 30) +
    at(308, 194, 0.62, maple("#FFC36B", "#9A4A16"), -20),
  winter: () =>
    at(318, 214, 1.6, snowflake(CREAM)) +
    at(262, 276, 0.9, snowflake("#CDEBFF")) +
    at(362, 292, 0.75, snowflake(CREAM)) +
    star4(268, 194, 4.4, CREAM),
  christmas_eve: () =>
    fullMoon(320, 224, 48, "#FFF3D6", "#D2B880") +
    on("#FFF3D6", at(338, 232, 0.66, sleigh("#1E2A4A"))) +
    star5(256, 172, 7, GOLD) +
    star4(374, 296, 4.4, CREAM) +
    star4(250, 300, 3.6, CREAM),
  christmas: () =>
    lights(228, 392, 150, 14, ["#FFD0D6", GOLD, "#E0FFEA", "#D6E6FF"], CREAM, 7) +
    at(318, 272, 1.35, tree("#8EE0A8", "#E8C9A8", GOLD, ["#C8323A", "#1F5FBF", "#B07E1E"])) +
    star4(254, 292, 4.4, CREAM) +
    star4(374, 300, 4.4, CREAM),
  new_years_eve: () =>
    burst(266, 194, 26, GOLD) +
    burst(366, 206, 18, CREAM, 12) +
    at(300, 288, 1.25, flute(CREAM, "#E8B23A"), -14) +
    at(334, 288, 1.25, flute(CREAM, "#E8B23A"), 14) +
    `<circle cx="316" cy="238" r="2.8" fill="${CREAM}"/><circle cx="322" cy="226" r="2.2" fill="${CREAM}"/><circle cx="312" cy="216" r="1.8" fill="${CREAM}"/>` +
    star4(318, 248, 7, GOLD),
  holidays: () =>
    lights(228, 392, 150, 14, ["#FFD0D6", GOLD, "#E0FFEA", "#D6E6FF"], CREAM, 7) +
    at(318, 264, 1.35, gift("#FFD0D6", "#C8323A", GOLD)) +
    at(262, 292, 0.8, gift("#A8CBFF", CREAM), -8) +
    star4(366, 300, 5, CREAM),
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

const CALM_ART: Record<HolidayId, () => string> = {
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
    ]),
  valentines_day: () =>
    (
      [
        [292, 390, 1.15, "#D8305E"],
        [334, 408, 0.85, "#E8608A"],
        [250, 418, 0.72, "#B8204A"],
      ] as const
    )
      .map(
        ([x, y, s, f]) =>
          `<path d="M${x} ${n(y + 28 * s)}Q${x + 6} ${n(y + 46)} ${x - 2} ${n(y + 64)}" stroke="${INK}" stroke-width="1.2" fill="none"/>` +
          at(x, y, s, heart(f, PALE)),
      )
      .join(""),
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
  independence_day: () =>
    burst(272, 392, 40, "#D8303A") +
    burst(120, 422, 30, "#2F5FC0", 12) +
    burst(340, 448, 20, "#D8303A", 12),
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
  halloween: () =>
    (
      [
        [250, 384, 1.1],
        [304, 404, 0.8],
        [350, 380, 0.65],
        [120, 412, 0.7],
      ] as const
    )
      .map(([x, y, s]) => at(x, y, s, bat("#1A0A2E", "#F2A25A")))
      .join(""),
  thanksgiving: () =>
    (
      [
        [150, 386],
        [126, 374],
        [102, 362],
        [78, 350],
        [126, 398],
        [102, 410],
        [78, 422],
      ] as const
    )
      .map(([x, y]) => goose(x, y, INK))
      .join("") +
    at(220, 440, 0.75, oak("#C8702A", "#4A200A"), -30) +
    at(330, 456, 0.6, maple("#D8941A", "#4A200A"), 30),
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
  christmas_eve: () =>
    at(170, 384, 1, sleigh("#1E2A4A"), -8) +
    star5(300, 370, 8, "#F2C14A", "#6A4A0A") +
    star5(46, 440, 5, "#F2C14A", "#6A4A0A"),
  christmas: () => lights(0, 390, 350, 40, ["#E8404A", "#E9A93A", "#2F9A5E", "#4F86D9"], CORD, 11),
  new_years_eve: () =>
    burst(262, 392, 42, "#D8941A") +
    burst(118, 428, 28, "#9C6AD8", 12) +
    burst(338, 448, 20, "#D8941A", 12),
  leap_day: () => "",
};

const frame = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844">${inner}</svg>`;

/** Home's drawing for a day, as a whole `<svg>`; null where a day has none. */
export function homeHolidayArt(art: HolidayArt): string | null {
  const inner = HOME_ART[art]();
  return inner ? frame(inner) : null;
}

/** A holiday's touch on the calm picture's open sky; null where it has none. */
export function calmHolidayArt(holiday: HolidayId): string | null {
  const inner = CALM_ART[holiday]();
  return inner ? frame(edgedForAnySky(inner)) : null;
}
