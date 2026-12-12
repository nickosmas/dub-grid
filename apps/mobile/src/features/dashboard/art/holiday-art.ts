import type { HolidayAccent, HolidayLook } from "@dubgrid/domain";

// Drawn in the calm picture's 390 x 844 frame. Home's motifs keep to x 228-386,
// y 148-334 and the strip above the date, beside the type and never under it.
const heart = (x: number, y: number, s: number, f: string, o = 1) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 6C-3-2-14-2-14 7C-14 14-6 19 0 24C6 19 14 14 14 7C14-2 3-2 0 6Z" fill="${f}" opacity="${o}"/>`;
const leafPath = "M0-18C10-12 12 2 0 18C-12 2-10-12 0-18Z";
const leaf = (x: number, y: number, s: number, r: number, f: string, o = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" opacity="${o}"><path d="${leafPath}" fill="${f}"/><path d="M0-14V16" stroke="rgba(0,0,0,.18)" stroke-width="1.2"/></g>`;
const star4 = (x: number, y: number, r: number, f: string, o = 1) =>
  `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${f}" opacity="${o}"/>`;
const burst = (x: number, y: number, r: number, f: string, o = 1, n = 12) =>
  `<g opacity="${o}">` +
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const x1 = x + Math.cos(a) * r * 0.35,
      y1 = y + Math.sin(a) * r * 0.35;
    const x2 = x + Math.cos(a) * r,
      y2 = y + Math.sin(a) * r;
    return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${f}" stroke-width="2.4" stroke-linecap="round"/><circle cx="${(x + Math.cos(a) * r * 1.16).toFixed(1)}" cy="${(y + Math.sin(a) * r * 1.16).toFixed(1)}" r="1.8" fill="${f}"/>`;
  }).join("") +
  `</g>`;
const shamrock = (x: number, y: number, s: number, f: string, o = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}">${[0, 120, 240].map((r) => `<g transform="rotate(${r})"><path d="M0 0C-4-6-14-8-14-16C-14-22-6-24 0-18C6-24 14-22 14-16C14-8 4-6 0 0Z" fill="${f}"/></g>`).join("")}<path d="M0 2Q4 14 10 22" stroke="${f}" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>`;
const blossom = (x: number, y: number, s: number, f: string, c: string, o = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}">${[0, 72, 144, 216, 288].map((r) => `<ellipse transform="rotate(${r}) translate(0 -9)" rx="6.5" ry="9" fill="${f}"/>`).join("")}<circle r="4" fill="${c}"/></g>`;
const lantern = (x: number, y: number, s: number, o = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}"><path d="M0-60V-22" stroke="#F6C453" stroke-width="1.6"/><rect x="-9" y="-24" width="18" height="6" rx="2" fill="#F6C453"/><ellipse cy="0" rx="24" ry="20" fill="#E8402F"/><path d="M-12-18Q-18 0-12 18M0-20V20M12-18Q18 0 12 18" stroke="#F6C453" stroke-width="1.4" fill="none" opacity=".8"/><rect x="-9" y="18" width="18" height="6" rx="2" fill="#F6C453"/><path d="M-3 24V40M0 24V42M3 24V40" stroke="#F6C453" stroke-width="1.4"/></g>`;
const diya = (x: number, y: number, s: number, o = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}"><circle cy="-14" r="16" fill="#FFD58A" opacity=".22"/><path d="M0-26C5-18 6-12 0-6C-6-12-5-18 0-26Z" fill="#FFC94A"/><path d="M0-20C2-16 2-12 0-9C-2-12-2-16 0-20Z" fill="#FFF3C4"/><path d="M-22-4H22C20 8 10 14 0 14C-10 14-20 8-22-4Z" fill="#E08A2E"/><path d="M-22-4H22" stroke="#F6C453" stroke-width="2"/></g>`;
const bat = (x: number, y: number, s: number, f: string, o = 1) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0C-3-4-6-4-8-2C-10-6-15-8-20-6C-17-4-16-1-16 2C-13 0-10 1-8 3C-6 1-3 1 0 4C3 1 6 1 8 3C10 1 13 0 16 2C16-1 17-4 20-6C15-8 10-6 8-2C6-4 3-4 0 0Z" fill="${f}" opacity="${o}"/>`;

const HOME_ART = {
  fireworksGold: () =>
    burst(318, 210, 34, "#FFD36E", 0.85) +
    burst(262, 290, 20, "#FFFFFF", 0.6, 10) +
    star4(360, 300, 6, "#FFD36E", 0.8) +
    star4(250, 186, 4, "#FFFFFF", 0.7),
  fireworks: () =>
    burst(318, 212, 34, "#FFFFFF", 0.8) +
    burst(258, 290, 22, "#F06A78", 0.85, 10) +
    star4(362, 296, 5, "#FFFFFF", 0.8) +
    star4(246, 196, 4, "#F06A78", 0.8),
  lanterns: () =>
    lantern(296, 226, 1, 0.95) + lantern(352, 266, 0.72, 0.9) + lantern(252, 290, 0.55, 0.85),
  hearts: () =>
    heart(316, 204, 2.2, "#FFFFFF", 0.32) +
    heart(262, 268, 1.3, "#FFC2D6", 0.8) +
    heart(352, 286, 1.0, "#FFFFFF", 0.55),
  shamrocks: () =>
    shamrock(314, 212, 1.6, "#FFFFFF", 0.3) +
    shamrock(258, 280, 0.95, "#C8F0D4", 0.75) +
    shamrock(356, 288, 0.75, "#FFFFFF", 0.5),
  blossoms: () =>
    blossom(314, 210, 1.7, "#FFFFFF", "#F6C453", 0.45) +
    blossom(258, 278, 1.0, "#F9C6DE", "#F6C453", 0.9) +
    blossom(358, 290, 0.8, "#FFFFFF", "#F6C453", 0.7),
  sun: () =>
    `<g opacity=".8"><circle cx="318" cy="226" r="34" fill="#FFD36E"/>${Array.from(
      { length: 12 },
      (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<path d="M${(318 + Math.cos(a) * 44).toFixed(1)} ${(226 + Math.sin(a) * 44).toFixed(1)}L${(318 + Math.cos(a) * 58).toFixed(1)} ${(226 + Math.sin(a) * 58).toFixed(1)}" stroke="#FFD36E" stroke-width="3" stroke-linecap="round"/>`;
      },
    ).join("")}</g>`,
  stars: () =>
    star4(316, 206, 12, "#FFFFFF", 0.7) +
    star4(268, 262, 7, "#FFE3A3", 0.85) +
    star4(356, 280, 8, "#FFFFFF", 0.55) +
    star4(250, 192, 4, "#FFFFFF", 0.6) +
    star4(330, 312, 4, "#FFE3A3", 0.7),
  leaves: () =>
    leaf(312, 210, 1.7, 30, "#F2A65A", 0.85) +
    leaf(262, 276, 1.15, -40, "#E8C36A", 0.9) +
    leaf(356, 290, 1.0, 70, "#D9653A", 0.9),
  moonBats: () =>
    `<circle cx="318" cy="220" r="40" fill="#FFE6B0" opacity=".14"/><path d="M326 186A34 34 0 1 0 346 236A27 27 0 0 1 326 186Z" fill="#FFE6B0" opacity=".9"/>` +
    bat(260, 250, 1.1, "#1E0B33", 0.85) +
    bat(286, 298, 0.8, "#1E0B33", 0.8) +
    bat(360, 292, 0.6, "#1E0B33", 0.75),
  diyas: () =>
    diya(318, 270, 1.4, 0.95) +
    diya(258, 300, 0.9, 0.9) +
    diya(362, 306, 0.8, 0.9) +
    star4(290, 198, 5, "#FFE3A3", 0.85) +
    star4(350, 214, 4, "#FFE3A3", 0.7),
  menorah: () => {
    const xs = [250, 266, 282, 298, 318, 338, 354, 370, 386].map((x) => x - 6);
    return `<g opacity=".95"><path d="M244 300Q312 330 380 300" stroke="#E9C46A" stroke-width="3" fill="none"/><path d="M312 312V326M296 330H328" stroke="#E9C46A" stroke-width="3" stroke-linecap="round"/>${xs
      .map((x, i) => {
        const tall = i === 4;
        const top = tall ? 240 : 256;
        return `<rect x="${x - 2}" y="${top}" width="4" height="${300 - top}" rx="2" fill="#F4F1E8"/><path d="M${x} ${top - 14}C${x + 4} ${top - 8} ${x + 4} ${top - 4} ${x} ${top - 1}C${x - 4} ${top - 4} ${x - 4} ${top - 8} ${x} ${top - 14}Z" fill="#FFC94A"/>`;
      })
      .join("")}</g>`;
  },
  twinkle: () => {
    const pts = [
      [0, 18],
      [60, 34],
      [120, 42],
      [180, 40],
      [240, 32],
      [300, 36],
      [360, 30],
      [390, 22],
    ];
    return (
      `<path d="M0 18C60 40 120 46 180 40S300 30 390 22" stroke="rgba(255,255,255,.35)" stroke-width="1.2" fill="none"/>` +
      pts
        .slice(1, -1)
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y + 4}" r="3.2" fill="#FFF3C4" opacity=".9"/><circle cx="${x}" cy="${y + 4}" r="8" fill="#FFF3C4" opacity=".18"/>`,
        )
        .join("") +
      star4(314, 214, 11, "#FFFFFF", 0.7) +
      star4(264, 270, 6, "#FFF3C4", 0.85) +
      star4(356, 284, 7, "#FFFFFF", 0.55)
    );
  },
  garland: () => {
    const cols = ["#F2545B", "#FFD36E", "#7FD6A4", "#F2545B", "#8FB8FF", "#FFD36E", "#F2545B"];
    const pts = [
      [40, 18],
      [92, 26],
      [146, 30],
      [200, 28],
      [254, 24],
      [306, 22],
      [356, 16],
    ];
    return (
      `<path d="M0 6C70 34 150 38 200 32S320 22 390 6" stroke="rgba(255,255,255,.4)" stroke-width="1.2" fill="none"/>` +
      pts
        .map(
          ([x, y], i) =>
            `<rect x="${x - 3}" y="${y - 2}" width="6" height="5" rx="1" fill="#2B3A33"/><ellipse cx="${x}" cy="${y + 8}" rx="4" ry="6" fill="${cols[i]}"/><circle cx="${x}" cy="${y + 8}" r="11" fill="${cols[i]}" opacity=".22"/>`,
        )
        .join("") +
      `<g opacity=".9"><path d="M312 196L338 246H286Z" fill="#2F8A5A"/><path d="M312 224L346 286H278Z" fill="#2A7D51"/><path d="M312 256L354 326H270Z" fill="#256F48"/><rect x="306" y="326" width="12" height="8" fill="#6B4A2E"/>${star4(312, 190, 9, "#FFD36E")}<circle cx="298" cy="262" r="3.5" fill="#F2545B"/><circle cx="326" cy="290" r="3.5" fill="#FFD36E"/><circle cx="300" cy="306" r="3.5" fill="#8FB8FF"/><circle cx="330" cy="246" r="3" fill="#F2545B"/></g>` +
      star4(256, 280, 5, "#FFFFFF", 0.7) +
      star4(366, 300, 5, "#FFFFFF", 0.6)
    );
  },
};

const CALM_ART: Record<HolidayAccent, () => string> = {
  fireworks: () =>
    burst(262, 330, 42, "#F06A78", 0.9) +
    burst(118, 410, 30, "#FFFFFF", 0.85, 10) +
    burst(338, 420, 20, "#9FC3FF", 0.85, 10) +
    star4(200, 300, 4, "#FFFFFF", 0.8),
  fireworksGold: () =>
    burst(262, 330, 42, "#FFD36E", 0.9) +
    burst(118, 410, 30, "#FFFFFF", 0.85, 10) +
    burst(338, 420, 20, "#FFB4C4", 0.85, 10),
  lanterns: () =>
    lantern(300, 440, 1.1, 0.95) + lantern(220, 480, 0.8, 0.9) + lantern(350, 510, 0.6, 0.85),
  garland: () => {
    const cols = [
      "#E8404A",
      "#E9A93A",
      "#3FA06C",
      "#E8404A",
      "#4F86D9",
      "#E9A93A",
      "#E8404A",
      "#3FA06C",
    ];
    return (
      `<path d="M0 556C80 590 170 598 240 584S350 562 390 548" stroke="#4A5A52" stroke-width="1.4" fill="none"/>` +
      [
        [30, 568],
        [80, 582],
        [130, 590],
        [180, 592],
        [230, 586],
        [280, 576],
        [330, 566],
        [372, 556],
      ]
        .map(
          ([x, y], i) =>
            `<ellipse cx="${x}" cy="${y + 9}" rx="4.5" ry="7" fill="${cols[i]}"/><circle cx="${x}" cy="${y + 9}" r="12" fill="${cols[i]}" opacity=".2"/>`,
        )
        .join("")
    );
  },
  diyas: () => diya(96, 628, 1.2, 0.95) + diya(196, 646, 0.9, 0.95) + diya(296, 634, 1.1, 0.95),
};

const HOME_ART_FOR: Record<HolidayLook, keyof typeof HOME_ART> = {
  newyear: "fireworksGold",
  lunar: "lanterns",
  valentine: "hearts",
  stpatrick: "shamrocks",
  spring: "blossoms",
  summer: "sun",
  juneteenth: "stars",
  fourth: "fireworks",
  labor: "stars",
  fall: "leaves",
  halloween: "moonBats",
  diwali: "diyas",
  thanksgiving: "leaves",
  hanukkah: "menorah",
  winter: "stars",
  holidays: "twinkle",
  christmas: "garland",
};

const frame = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844">${inner}</svg>`;

/** The drawing beside Home's greeting and hours for a look, as a whole `<svg>`. */
export function homeHolidayArt(look: HolidayLook): string {
  return frame(HOME_ART[HOME_ART_FOR[look]]());
}

/** The holiday's touch on the calm picture, in the sky between the sentence and the hills. */
export function calmHolidayArt(accent: HolidayAccent): string {
  return frame(CALM_ART[accent]());
}
