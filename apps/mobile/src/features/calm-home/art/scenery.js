// The calm Home's pictures, drawn as SVG markup. Authored on the "Calmer absences on the
// phone" design canvas and kept as the canvas has it, so the two stay one drawing.
import { FULL, moonLit, moonPath, moonShows } from "./moon";
// ---- colour and drawing helpers
const mix = (a, b, t) =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const rand = (seed) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const SKY = {
  dawn: ["#CBD6F3", "#EFDDE6", "#FDE9D6"],
  day: ["#C9DEFB", "#DDEBFC", "#F3F7FC"],
  evening: ["#B4C0EA", "#EBCFE0", "#FCD9B6"],
  night: ["#131F45", "#28396E", "#4A62A3"],
};
const C = {
  leafL: "#D3E6C6",
  leaf: "#B2D5AB",
  leafD: "#8ABB95",
  pine: "#6C9F90",
  pineD: "#4F8278",
  sand: "#F6E5C8",
  sandD: "#EBCFA4",
  coral: "#F09C86",
  peach: "#F9CDAE",
  gold: "#F6C667",
  cream: "#FFF5E4",
  sea: "#97CEE2",
  seaD: "#68AED2",
  seaL: "#C2E5EE",
  lilac: "#CFC6EA",
  plum: "#978BC6",
  rose: "#F0B7C2",
  slateL: "#C5D3EC",
  slate: "#9DB3DA",
  slateD: "#7C95C4",
  ink: "#3E5180",
  snow: "#F6F9FE",
  trunk: "#8F7468",
  brown: "#C29A7B",
  white: "#FFFFFF",
  berry: "#D9707E",
  teal: "#6FB9B4",
  gray: "#C9D0DC",
  grayD: "#AAB4C6",
  mist: "#E4E9F3",
};
const f1 = (n) => Math.round(n * 10) / 10;
const P = (d, f, o) => `<path d="${d}" fill="${f}"${o != null ? ` opacity="${o}"` : ""}/>`;
const L = (d, s, w, o) =>
  `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o != null ? ` opacity="${o}"` : ""}/>`;
const O = (x, y, r, f, o) =>
  `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${f}"${o != null ? ` opacity="${o}"` : ""}/>`;
const E = (x, y, a, b, f, o) =>
  `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(a)}" ry="${f1(b)}" fill="${f}"${o != null ? ` opacity="${o}"` : ""}/>`;
const R = (x, y, w, h, r, f, o) =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${r}" fill="${f}"${o != null ? ` opacity="${o}"` : ""}/>`;
// A shape that holds others up (a wall under its roof, the ground under a figure): it
// must stand out from what lies behind it, or what it holds seems to float.
// `shape-contrast.test.ts` holds every marked shape to that.
const SUP = (inner) => `<g data-support="">${inner}</g>`;
// The rim drawn round a support where its fill alone would sink into what's behind it.
// A white fence vanishes in snow, and so would a snowman before it: winter's is weathered wood.
const fence = (x) => (x.ice ? mix(x.c.trunk, x.c.white, 0.3) : x.c.white);
const LUM = new Map();
const lum = (h) => {
  if (LUM.has(h)) return LUM.get(h);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  LUM.set(h, l);
  return l;
};
const ratio = (a, b) => {
  const [lo, hi] = [lum(a), lum(b)].sort((p, q) => p - q);
  return (hi + 0.05) / (lo + 0.05);
};
// How the dark theme deepens the sky (calmDark in lib/scene.ts): toward what, by stop.
const DEEP = {
  day: ["#1A3F9C", [0.86, 0.72, 0.5]],
  night: ["#0A0F1E", [0.6, 0.5, 0.4]],
  dawn: ["#2B2363", [0.82, 0.66, 0.44]],
  evening: ["#2B2363", [0.82, 0.66, 0.44]],
};
// The sky low down, where buildings stand, in both themes.
const skyBehind = (x) => {
  const sk = x.sk || SKY[x.time],
    [deep, by] = DEEP[x.time];
  const low = [sk[1], sk[2], mix(sk[1], deep, by[1]), mix(sk[2], deep, by[2])];
  // A low sun sits behind the rooftops at dawn and dusk.
  return x.night ? low : [...low, x.sun];
};
// A wall's color, nudged lighter or darker only as far as it takes to stand out from
// everything behind it (owner, 2026-12-13: no outlines on buildings).
const STOOD = new Map();
const standOut = (c, behind, bar = 1.4, toward = ["#FFFFFF", "#0B0F22"]) => {
  const key = `${c}|${behind.join()}|${bar}|${toward.join()}`;
  if (!STOOD.has(key)) STOOD.set(key, nudge(c, behind, bar, toward));
  return STOOD.get(key);
};
const nudge = (c, behind, bar, toward) => {
  const worst = (h) => Math.min(...behind.map((b) => ratio(h, b)));
  if (worst(c) >= bar) return c;
  let best = c;
  for (let t = 0.025; t <= 0.9; t += 0.025) {
    for (const to of toward) {
      const h = mix(c, to, t);
      if (worst(h) >= bar) return h;
      if (worst(h) > worst(best)) best = h;
    }
  }
  return best;
};
const at = (x, y, s, inner, cls) =>
  `<g transform="translate(${f1(x)} ${f1(y)}) scale(${s})">${cls ? `<g class="${cls}">${inner}</g>` : inner}</g>`;
const flip = (inner) => `<g transform="translate(390 0) scale(-1 1)">${inner}</g>`;
// A place's one landmark (the barn, the pond, the train), which the land running
// on past a wide page's picture leaves out: there is only one of it.
const lone = (x, drawn) => (x.beyond ? "" : drawn);
const smooth = (pts) => {
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] || pts[i],
      b = pts[i],
      c = pts[i + 1],
      e = pts[i + 2] || c;
    d += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return d;
};
const ridge = (r, y, amp, n) => {
  const pts = Array.from({ length: n + 1 }, (_, i) => [
    -20 + (430 * i) / n,
    y + (i % 2 ? 1 : -1) * amp * (0.45 + 0.55 * r()),
  ]);
  if (!r.wide) return smooth(pts) + "V860H-20Z";
  // Mirrored past the edges, it lies level where it meets itself: no crease.
  pts[0][0] = 0;
  pts[n][0] = 390;
  const all = [[-pts[1][0], pts[1][1]], ...pts, [780 - pts[n - 1][0], pts[n - 1][1]]];
  return smooth(all) + `V860H${f1(all[0][0])}Z`;
};
const wave = (y, amp, n, ph) =>
  smooth(
    Array.from({ length: n * 2 + 3 }, (_, i) => [
      -40 + (470 * i) / (n * 2 + 1),
      y + ((i + ph) % 2 ? amp : -amp),
    ]),
  ) + "V860H-40Z";
// A picture's setting: the hour, a random source, and colours toned to the hour.
const mul = (a, m) =>
  "#" +
  [1, 3, 5]
    .map((i, j) =>
      Math.round((parseInt(a.slice(i, i + 2), 16) * m[j]) / 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const LAND = new Set([
  "leafL",
  "leaf",
  "leafD",
  "pine",
  "pineD",
  "sand",
  "sandD",
  "sea",
  "seaD",
  "seaL",
  "lilac",
  "plum",
  "slateL",
  "slate",
  "slateD",
  "snow",
  "gray",
  "grayD",
  "mist",
]);
const MUL = {
  day: null,
  dawn: [
    [252, 238, 238],
    [255, 246, 242],
  ],
  evening: [
    [226, 200, 226],
    [246, 222, 226],
  ],
  night: [
    [78, 100, 168],
    [158, 166, 216],
  ],
};
// Evening light warms grass without draining its green: the land's pink cast turns a
// green toward khaki, which reads as dry ground (owner, 2026-12-14).
const GREEN = new Set(["leafL", "leaf", "leafD", "pine", "pineD"]);
const DUSK_GREEN = [222, 214, 214];
const setting = (time, seed, grass = true) => {
  const m = MUL[time],
    r = rand(seed + 11),
    c = {};
  for (const k in C)
    c[k] = m
      ? mul(C[k], grass && time === "evening" && GREEN.has(k) ? DUSK_GREEN : m[LAND.has(k) ? 0 : 1])
      : C[k];
  if (time === "night") {
    c.snow = mul(C.snow, [112, 132, 196]);
    c.trunk = mul(C.trunk, [100, 105, 170]);
    c.ink = "#16224C";
  }
  return {
    time,
    night: time === "night",
    lit: time === "evening" || time === "night",
    seed,
    r,
    c,
    k: (h) => (m ? mul(h, m[1]) : h),
    sun:
      time === "night"
        ? "#E6ECFA"
        : time === "evening"
          ? "#F2A066"
          : time === "dawn"
            ? "#F6BC7C"
            : "#F8CE74",
    glow: time === "night" ? "#FFD98A" : "#FFE7A8",
    cloud: time === "night" ? "#5C72AE" : time === "evening" ? "#FFEBD9" : "#FFFFFF",
  };
};
const stars = (x) => {
  const r = rand(x.seed + 77);
  return Array.from({ length: 26 }, (_, i) =>
    O(
      r() * 390,
      i % 3 ? 240 + r() * 280 : 20 + r() * 90,
      r() < 0.3 ? 1.6 : 1,
      "#E6ECFA",
      f1(0.35 + r() * 0.5),
    ),
  ).join("");
};
const moon = (x, mx, my, s = 1) =>
  moonShows(x.moonAge)
    ? at(mx, my, s, O(0, 0, 46, x.sun, 0.07) + P(moonPath(x.moonAge, 23), x.sun))
    : "";
const sunAt = (x, sx, sy, r = 32) =>
  x.night
    ? stars(x) + moon(x, sx, sy, r / 30)
    : O(sx, sy, r * 2.7, x.sun, 0.12) + O(sx, sy, r * 1.75, x.sun, 0.16) + O(sx, sy, r, x.sun);
const cloud = (x, cx, cy, s, o, cls) =>
  at(
    cx,
    cy,
    s,
    `<g opacity="${o}">` +
      R(0, 22, 130, 28, 14, x.cloud) +
      O(46, 26, 24, x.cloud) +
      O(80, 24, 19, x.cloud) +
      "</g>",
    cls || "drift",
  );
const bird = (cx, cy, s, col) => at(cx, cy, s, L("M-10 1Q-5-7 0 0Q5-7 10 1", col, 2.4));
const flock = (x, cx, cy, n = 3) =>
  Array.from({ length: n }, (_, i) =>
    bird(
      cx + i * 24 - (i % 2) * 6,
      cy + (i % 2) * 14 + i * 3,
      0.8 + 0.2 * ((i + 1) % 2),
      x.night ? "#A9B8E0" : x.c.ink,
    ),
  ).join("");
// ---- things
const T = {
  tree: (x, a, b) =>
    R(-3.5, -30, 7, 30, 3, x.c.trunk) +
    O(0, -52, 25, b || x.c.leafD) +
    O(-17, -40, 17, b || x.c.leafD) +
    O(17, -40, 17, b || x.c.leafD) +
    O(-6, -58, 12, a || x.c.leaf, 0.8),
  pine: (x, a) =>
    R(-3, -12, 6, 12, 2, x.c.trunk) +
    P("M0-74L18-42H-18Z", a || x.c.pine) +
    P("M0-58L23-24H-23Z", a || x.c.pine) +
    P("M0-40L28-8H-28Z", a || x.c.pine),
  palm: (x) =>
    L("M0 0C-2-34 4-66 18-92", x.c.trunk, 6) +
    [
      "M18-92C-6-112-30-102-40-82C-22-92-2-92 18-92Z",
      "M18-92C0-122-14-126-32-122C-12-112 4-104 18-92Z",
      "M18-92C42-118 66-108 72-86C56-96 38-96 18-92Z",
      "M18-92C34-124 52-126 64-120C48-112 32-104 18-92Z",
      "M18-92C22-70 14-56 2-48C6-62 8-78 18-92Z",
      "M18-92C32-76 36-62 34-48C28-60 20-74 18-92Z",
    ]
      .map((d, i) => P(d, i % 2 ? x.c.pine : x.c.pineD))
      .join(""),
  umbrella: (x) =>
    L("M0 0L10-74", x.c.cream, 4) +
    `<g transform="rotate(8 10 -74)">` +
    P("M-44-66A54 46 0 0 1 64-66Z", x.c.coral) +
    P("M-14-66C-10-96 4-110 10-112C16-110 30-96 34-66Z", x.c.cream) +
    "</g>" +
    `<g transform="translate(26 -4) skewX(-24)">` +
    R(0, 0, 64, 14, 4, x.c.teal) +
    R(14, 0, 10, 14, 0, x.c.cream) +
    R(40, 0, 10, 14, 0, x.c.cream) +
    "</g>",
  boat: (x) =>
    L("M2-58V-4", x.c.trunk, 2.6) +
    P("M0-52V-6H-28Z", x.c.white) +
    P("M4-42V-6H24Z", x.c.peach) +
    P("M-34-3H32L24 11H-24Z", x.c.coral),
  canoe: (x) =>
    P("M-46-8C-30 2 30 2 46-8C42 8 30 12 0 12C-30 12-42 8-46-8Z", x.c.coral) +
    L("M-10-4L-30-30M10-4L34-26", x.c.trunk, 3),
  lighthouse: (x) =>
    P("M-13 0L-8-76H8L13 0Z", x.c.white) +
    P("M-11.4-22L-10-44H10L11.4-22Z", x.c.coral) +
    R(-9, -92, 18, 16, 2, x.lit ? x.glow : x.c.gold) +
    P("M-12-92L0-104L12-92Z", x.c.coral) +
    R(-13, -78, 26, 4, 2, x.c.ink),
  tent: (x) =>
    P("M-50 0L0-62L50 0Z", x.c.coral) +
    P("M0-62L50 0H16Z", x.c.peach) +
    P("M-14 0L0-34L14 0Z", x.night ? x.glow : x.c.cream),
  fire: (x) =>
    O(0, -6, 18, "#FFC36B", 0.25) +
    P("M0-24C10-14 10-4 0 0C-10-4-8-12 0-24Z", "#F6A24E") +
    P("M0-12C5-8 5-2 0 0C-5-2-4-6 0-12Z", "#FFE08A") +
    L("M-12 2L12-2M-12-2L12 2", x.c.trunk, 4),
  cactus: (x) =>
    R(-9, -76, 18, 76, 9, x.c.pine) +
    L("M-9-34H-22V-52M9-26H24V-46", x.c.pine, 12) +
    O(0, -78, 5, x.c.rose),
  cabin: (x) =>
    R(22, -70, 9, 22, 1, x.c.brown) +
    R(-32, -38, 64, 38, 3, x.c.brown) +
    P("M-42-36L0-72L42-36Z", x.c.ink) +
    R(-22, -27, 17, 15, 2, x.night || x.time === "evening" ? x.glow : x.c.cream) +
    R(7, -28, 17, 28, 3, x.c.trunk),
  smoke: (x) => L("M0 0C-8-12 8-20 0-34C-6-46 6-52 2-62", x.cloud, 6, 0.6),
  hammock: (x) =>
    at(-84, 0, 1.25, T.tree(x)) +
    at(84, 0, 1.25, T.tree(x, x.c.leafL, x.c.leaf)) +
    P("M-80-38C-40 2 40 2 80-38C44-4 40 8 0 8C-40 8-44-4-80-38Z", x.c.coral) +
    L("M-80-38C-40 0 40 0 80-38", x.c.cream, 3) +
    E(-24, -11, 17, 7, x.c.cream),
  kite: (x, a, b) =>
    L("M0 34C14 54-10 66 4 90C14 108-6 118 0 132", x.c.ink, 1.6, 0.6) +
    [58, 86, 112]
      .map((y, i) => P(`M-7 ${y}L7 ${y + 8}V${y}L-7 ${y + 8}Z`, i % 2 ? x.c.gold : x.c.teal))
      .join("") +
    P("M0-42L26-6L0 34L-26-6Z", a || x.c.coral) +
    P("M0-42L26-6H0Z", b || x.c.gold) +
    P("M0 34L-26-6H0Z", b || x.c.peach),
  bike: (x) => {
    const k = x.c.ink;
    return (
      O(-32, -22, 22, "none") +
      `<g fill="none" stroke="${k}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="-32" cy="-22" r="21"/><circle cx="34" cy="-22" r="21"/><path stroke="${x.c.coral}" stroke-width="5" d="M-32-22L-12-54H22L34-22M22-54L-2-22H-32M-12-54L-2-22"/><path d="M-12-54L-15-62M-24-62H-6M22-54L19-68L32-72"/></g>` +
      R(22, -70, 26, 20, 4, x.c.brown) +
      O(28, -74, 6, x.c.rose) +
      O(37, -77, 7, x.c.gold) +
      O(44, -72, 5, x.c.white)
    );
  },
  picnic: (x) =>
    P("M-70 0L-46-22H50L76 0Z", x.c.coral) +
    P("M-58-11L-52-16H62L68-11ZM-22 0L-14-22H2L-2 0ZM22 0L20-22H34L44 0Z", x.c.cream, 0.75) +
    R(-26, -44, 44, 28, 5, x.c.brown) +
    L("M-22-44C-20-66 12-66 14-44", x.c.trunk, 4) +
    R(-28, -46, 48, 8, 4, x.c.trunk) +
    O(38, -14, 8, x.c.berry) +
    R(52, -32, 9, 22, 4, x.c.teal),
  balloon: (x, a, b) =>
    P(
      "M0-40C24-40 38-23 38-3C38 18 18 31 8 44H-8C-18 31-38 18-38-3C-38-23-24-40 0-40Z",
      a || x.c.coral,
    ) +
    P(
      "M0-40C10-40 15-23 15-3C15 18 8 31 4 44H-4C-8 31-15 18-15-3C-15-23-10-40 0-40Z",
      b || x.c.cream,
    ) +
    L("M-7 45L-5 55M7 45L5 55", x.c.trunk, 1.6) +
    R(-7, 55, 14, 10, 3, x.c.brown),
  lantern: (x, a) =>
    O(0, 0, 30, "#FFC97A", x.night || x.time === "evening" ? 0.28 : 0.12) +
    P("M-15-20H15L20 14C14 22-14 22-20 14Z", a || "#F6A96B") +
    P("M-7-20H7L9 19C5 21-5 21-9 19Z", "#FFD9A0"),
  mill: (x) =>
    P("M-17 0L-11-70H11L17 0Z", x.c.cream) +
    P("M-13-68C-12-88 12-88 13-68Z", x.c.coral) +
    R(-6, -22, 12, 22, 6, x.c.brown) +
    `<g class="spin" style="transform-origin:0 -72px">` +
    [0, 90, 180, 270]
      .map(
        (a) =>
          `<g transform="translate(0 -72) rotate(${a + 20})">` +
          R(-2, -52, 4, 52, 2, x.c.trunk) +
          R(2, -52, 13, 38, 2, x.c.white, 0.92) +
          "</g>",
      )
      .join("") +
    "</g>" +
    O(0, -72, 4, x.c.trunk),
  plane: (x) =>
    P("M-40 6L46-22L2 22L-4 10Z", x.c.white) +
    P("M-4 10L46-22L-12 8L-8 26Z", x.c.slateL) +
    P("M2 22L-4 10L-8 26Z", x.c.slate),
  snowman: (x) => {
    // Never ringed: snow reads pale, white by day and blue-white under the moon.
    const snow = x.night ? "#DCE4F5" : "#FFFFFF";
    return (
      SUP(O(0, -26, 27, snow) + O(0, -66, 20, snow)) +
      R(-17, -96, 34, 6, 3, x.c.ink) +
      R(-11, -114, 22, 20, 4, x.c.ink) +
      O(-6, -69, 2.2, "#2C3A60") +
      O(7, -69, 2.2, "#2C3A60") +
      P("M0-65L18-61L0-59Z", x.c.coral) +
      L("M-16-49C-6-43 8-43 17-49", x.c.berry, 7) +
      R(6, -48, 9, 24, 4, x.c.berry)
    );
  },
  gift: (x, a, b) =>
    R(-22, -34, 44, 34, 4, a || x.c.teal) +
    R(-26, -42, 52, 12, 4, a || x.c.teal) +
    R(-4, -42, 8, 42, 0, b || x.c.cream) +
    L("M0-43C-18-62-26-44 0-43C18-62 26-44 0-43", b || x.c.cream, 4),
  mug: (x, a) =>
    L("M-8-50C-14-60-2-66-8-78M8-52C2-62 14-68 8-80", x.cloud, 4, 0.75) +
    L("M22-36C42-38 42-12 20-13", a || x.c.coral, 7) +
    P("M-24-44H24V-10C24-3 18 0 12 0H-12C-18 0-24-3-24-10Z", a || x.c.coral) +
    E(0, -44, 24, 5, x.c.trunk),
  book: (x, a, b) =>
    R(-36, -10, 72, 10, 3, a || x.c.plum) +
    R(-32, -8, 66, 6, 2, x.c.cream) +
    R(-30, -22, 62, 12, 3, b || x.c.teal) +
    R(-26, -19, 56, 6, 2, x.c.cream),
  pot: (x, a) =>
    L(
      "M0-26C0-50-4-64-14-80M0-30C2-56 10-70 22-84M0-26C-6-40-20-50-32-52M0-26C8-42 20-48 34-48",
      x.c.pineD,
      3,
    ) +
    E(-16, -84, 8, 15, x.c.leafD) +
    E(24, -88, 9, 16, x.c.pine) +
    `<g transform="rotate(-60 -34 -54)">` +
    E(-34, -54, 8, 15, x.c.pine) +
    "</g>" +
    `<g transform="rotate(62 36 -50)">` +
    E(36, -50, 8, 15, x.c.leafD) +
    "</g>" +
    P("M-22-32H22L16 0H-16Z", a || x.c.coral) +
    R(-25, -36, 50, 9, 3, a || x.c.coral),
  vase: (x, a) =>
    L("M0-40C-2-66 2-84-4-104", x.c.pineD, 3) +
    L("M-1-70C8-76 14-78 18-84", x.c.pineD, 2.4) +
    E(20, -88, 5, 9, x.c.leafD) +
    [0, 72, 144, 216, 288]
      .map(
        (q) =>
          `<g transform="translate(-4 -110) rotate(${q})">` +
          E(0, -9, 6.5, 11, a || x.c.white) +
          "</g>",
      )
      .join("") +
    O(-4, -110, 5, x.c.gold) +
    P("M-8-46H8C8-34 20-28 20-14C20-4 14 0 0 0C-14 0-20-4-20-14C-20-28-8-34-8-46Z", x.c.slateL),
  candle: (x) =>
    O(0, -60, 34, "#FFD48A", 0.2) +
    O(0, -60, 18, "#FFD48A", 0.3) +
    P("M0-74C7-64 7-54 0-50C-7-54-6-64 0-74Z", "#FFC768") +
    R(-11, -48, 22, 48, 4, x.c.cream) +
    E(0, -2, 26, 5, x.c.slate),
  radio: (x) =>
    L("M14-46L34-82", x.c.ink, 2.6) +
    R(-40, -46, 80, 46, 9, x.c.coral) +
    R(-40, -46, 80, 16, 8, x.c.peach) +
    O(-18, -15, 11, x.c.cream) +
    [0, 1, 2].map((i) => R(4, -25 + i * 8, 28, 3.4, 1.7, x.c.cream)).join(""),
  case_: (x) =>
    L("M-12-58V-70H12V-58", x.c.trunk, 5) +
    R(-42, -58, 84, 58, 9, x.c.teal) +
    R(-24, -58, 7, 58, 0, x.c.cream) +
    R(17, -58, 7, 58, 0, x.c.cream),
  hat: (x) =>
    E(0, -5, 50, 9, x.c.sandD) +
    P("M-28-8C-28-44 28-44 28-8Z", x.c.sand) +
    P("M-28-14H28V-6H-28Z", x.c.coral),
  cat: (x, a) => {
    const k = a || x.k("#E8B487"),
      d = mix(k, "#4A3B4E", 0.45);
    return (
      L("M44-6C64-8 66-28 52-30", k, 9) +
      E(6, -19, 44, 20, k) +
      O(-32, -24, 18, k) +
      P("M-47-32L-46-50L-34-40ZM-30-40L-18-50L-18-30Z", k) +
      L("M-42-23Q-38-19-34-23M-29-23Q-25-19-21-23", d, 2) +
      P("M-33-17L-30-17L-31.5-15Z", d) +
      L("M6-36V-27M18-35V-27M30-32V-25", mix(k, "#9A5B3C", 0.3), 4)
    );
  },
  catSit: (x, a) => {
    const k = a || x.k("#5B6488");
    return (
      L("M18-4C42-2 40-30 34-34", k, 8) +
      P("M-20 0C-24-34-10-52 0-52C10-52 24-34 20 0Z", k) +
      O(0, -60, 18, k) +
      P("M-16-66L-16-86L-4-76ZM4-76L16-86L16-66Z", k)
    );
  },
  whale: (x) =>
    P(
      "M-70-6C-72-44-20-58 18-42C44-32 56-30 66-52C58-62 50-66 46-76C58-76 66-70 70-62C76-72 84-76 96-76C92-64 84-58 76-54C72-22 52 0 18 4H-58C-66 4-70 0-70-6Z",
      x.c.slateD,
    ) +
    P("M-70-4C-50 0-30-2-4-4C-6 2-10 4-16 4H-58C-65 4-69 2-70-4Z", x.c.slateL) +
    O(-44, -24, 3.4, "#22305A") +
    L("M-26-49C-28-65-40-69-46-61M-26-49C-24-67-12-71-6-63", x.c.white, 4, 0.85),
  duckF: (x) =>
    E(0, -6, 40, 12, x.c.coral) +
    E(0, -9, 24, 5, x.c.sea) +
    P(
      "M-34-10C-40-30-28-32-18-22H12C14-30 10-34 12-44C14-58 36-58 38-44C40-34 34-30 34-18C32-4 16 0 0 0C-18 0-30-2-34-10Z",
      x.c.gold,
    ) +
    P("M37-47L52-43L38-38Z", x.c.coral) +
    O(28, -46, 2.6, x.k("#3A3350")),
  duck: (x, a) =>
    P(
      "M-30-14C-32-22-28-24-20-18H6C8-26 6-34 14-38C24-42 32-34 30-26C28-18 26-14 24-8C20 2 4 4-8 4C-20 4-28-4-30-14Z",
      a || x.c.white,
    ) +
    P("M30-32L42-28L30-25Z", x.c.coral) +
    O(23, -31, 2, x.k("#3A3350")),
  rabbit: (x, a) => {
    const k = a || x.k("#F3E6DC");
    return (
      E(-14, -60, 6, 20, k) +
      `<g transform="rotate(14 2 -60)">` +
      E(2, -60, 6, 20, k) +
      "</g>" +
      E(14, -18, 28, 18, k) +
      O(-7, -34, 16, k) +
      O(42, -14, 8, x.c.white) +
      O(-12, -36, 2.2, x.k("#4A3B4E")) +
      E(-8, -2, 10, 4, k) +
      E(20, -1, 16, 4, k)
    );
  },
  dog: (x) => {
    const k = x.k("#D9AE84");
    return (
      L("M22-8C40-14 40-32 34-38", k, 8) +
      P("M-18 0C-20-30-8-44 4-44C18-44 26-22 24 0Z", k) +
      L("M-12-22V-3M0-22V-3", mix(k, "#5A3A2A", 0.22), 6.5) +
      R(-18, -4.5, 11, 4.5, 1.5, mix(k, "#5A3A2A", 0.22)) +
      R(-6, -4.5, 11, 4.5, 1.5, mix(k, "#5A3A2A", 0.22)) +
      O(-4, -54, 19, k) +
      E(-20, -52, 7, 15, x.c.trunk) +
      E(13, -52, 7, 15, x.c.trunk) +
      E(-6, -46, 9, 6, x.c.cream) +
      O(-6, -49, 3, x.k("#3A3350")) +
      O(-11, -57, 2, x.k("#3A3350")) +
      O(1, -57, 2, x.k("#3A3350")) +
      L("M-16-36C-8-30 4-30 12-36", x.c.berry, 5)
    );
  },
  sheep: (x) =>
    L("M-14-6V4M14-6V4", x.k("#6A6F8E"), 5) +
    [
      [-22, -20, 16],
      [-8, -30, 17],
      [10, -30, 17],
      [24, -19, 15],
      [0, -16, 22],
    ]
      .map((q) => O(q[0], q[1], q[2], x.c.snow))
      .join("") +
    E(-34, -22, 12, 14, x.k("#6A6F8E")) +
    E(-46, -28, 7, 4, x.k("#6A6F8E")) +
    L("M-40-21Q-37-18-34-21", x.c.snow, 1.8) +
    `<text x="-58" y="-48" font-family="Inter" font-size="15" font-weight="600" fill="${x.night ? "#C3CEE8" : x.c.slateD}">z</text><text x="-72" y="-64" font-family="Inter" font-size="20" font-weight="600" fill="${x.night ? "#C3CEE8" : x.c.slateD}">z</text>`,
  owl: (x) => {
    const k = x.k("#A88C7E");
    return (
      L("M-70 4C-30-4 30 8 74-2", x.c.trunk, 7) +
      P("M-24-4C-32-40-22-64 0-64C22-64 32-40 24-4C12 4-12 4-24-4Z", k) +
      P("M-20-58L-24-74L-8-63ZM20-58L24-74L8-63Z", k) +
      E(0, -18, 15, 18, x.c.sand) +
      O(-9, -46, 9.5, x.c.cream) +
      O(9, -46, 9.5, x.c.cream) +
      L("M-14-45Q-9-40-4-45M4-45Q9-40 14-45", x.k("#4A3B4E"), 2) +
      P("M-3-38H3L0-32Z", x.c.gold)
    );
  },
  bear: (x) => {
    const k = x.k("#A88468");
    return (
      E(14, -26, 56, 27, k) +
      O(-42, -28, 25, k) +
      O(-60, -46, 9, k) +
      O(-26, -50, 9, k) +
      E(-48, -20, 12, 8.5, x.c.sand) +
      O(-50, -23, 3, x.k("#3A3350")) +
      L("M-56-33Q-52-29-48-33M-39-33Q-35-29-31-33", x.k("#3A3350"), 2) +
      P("M-14 0C-14-34 0-54 26-54C58-54 72-32 70 0Z", x.c.coral) +
      [0, 1, 2].map((i) => L(`M${4 + i * 20} -${48 - i * 2}V-4`, x.c.cream, 3, 0.7)).join("")
    );
  },
  deer: (x) => {
    const k = x.k("#C9A083");
    return (
      L("M-22-6V24M-12-6V24M24-6V24M34-8V24", k, 5) +
      P("M-30-30C-30-40 10-36 36-32C46-28 42-4 34-4H-22C-30-4-32-18-30-30Z", k) +
      P("M-30-30L-44-70L-28-70L-8-34Z", k) +
      E(-42, -74, 15, 8.5, k) +
      E(-24, -80, 8, 4, k) +
      L("M-34-80C-36-96-46-98-48-108M-38-92L-30-104M-30-80C-26-94-16-96-14-106", x.c.trunk, 3) +
      O(-44, -76, 2, x.k("#3A3350")) +
      E(42, -28, 6, 5, x.c.cream)
    );
  },
  fox: (x) => {
    const k = x.k("#E79A6B");
    return (
      P("M16-4C50 4 64-26 44-44C46-26 30-20 14-18Z", k) +
      P("M44-44C50-38 50-30 46-26C42-32 42-38 44-44Z", x.c.cream) +
      P("M-18 0C-20-26-8-42 2-42C14-42 24-22 22 0Z", k) +
      P("M-22-72L-4-60L14-72C18-52 8-38-4-34C-16-38-26-52-22-72Z", k) +
      P(
        "M-20-56C-14-54-8-48-4-36C-14-38-20-46-20-56ZM12-56C6-54 0-48-4-36C6-38 12-46 12-56Z",
        x.c.cream,
      ) +
      O(-4, -36, 3, x.k("#3A3350")) +
      O(-11, -52, 2, x.k("#3A3350")) +
      O(3, -52, 2, x.k("#3A3350")) +
      E(2, -12, 9, 14, x.c.cream)
    );
  },
  hog: (x) => {
    let s = "";
    for (let i = 0; i < 9; i++) {
      const q = Math.PI * (0.02 + i * 0.118);
      s += `M${f1(6 - 36 * Math.cos(q))} ${f1(-4 - 30 * Math.sin(q))}L${f1(6 - 48 * Math.cos(q))} ${f1(-4 - 41 * Math.sin(q))}`;
    }
    return (
      L(s, x.c.trunk, 6) +
      P("M-34 0C-32-44 44-44 44 0Z", x.c.trunk) +
      P("M-34 0C-34-18-28-24-20-24C-10-22-8-10-10 0ZM-30-14L-48-4L-30 0Z", x.c.sand) +
      O(-48, -4, 3.4, x.k("#3A3350")) +
      O(-28, -13, 2.2, x.k("#3A3350")) +
      at(14, -44, 0.6, O(0, -8, 10, x.c.berry) + L("M0-18L3-25", x.c.pineD, 3))
    );
  },
  snail: (x) =>
    P("M-46 0C-46-8-42-12-34-12C-26-12-26-8-20-8H40C50-8 54-2 58 0Z", x.c.sand) +
    L("M-36-10L-42-30M-30-10L-28-30", x.c.sand, 4) +
    O(-42, -32, 3.2, x.c.trunk) +
    O(-28, -32, 3.2, x.c.trunk) +
    O(14, -30, 28, x.c.rose) +
    L("M14-30C14-38 26-36 26-26C26-12 0-12 0-32C0-50 34-52 36-28", x.c.coral, 4.5),
  heron: (x) =>
    L("M-4 0L-2-40M8 0L4-40", x.c.trunk, 2.6) +
    P("M-30-46C-20-64 14-66 26-52C20-36-8-32-30-46Z", x.c.slateL) +
    L("M22-54C38-66 18-84 30-100", x.c.slateL, 8) +
    E(34, -104, 11, 7, x.c.slateL) +
    P("M42-107L70-102L42-100Z", x.c.gold) +
    L("M26-109C18-112 12-110 8-106", x.c.ink, 2.6) +
    O(36, -106, 1.8, x.k("#22305A")),
  lily: (x) =>
    E(6, 0, 56, 11, x.c.pine) +
    P("M6 0L62-5L60 5Z", x.c.sea, 0.6) +
    [-52, -26, 0, 26, 52]
      .map(
        (q) =>
          `<g transform="rotate(${q} 0 -2)">` +
          P(
            "M0-2C-13-18-9-34 0-44C9-34 13-18 0-2Z",
            Math.abs(q) > 40 ? x.c.rose : x.c.white,
            0.95,
          ) +
          "</g>",
      )
      .join("") +
    O(0, -8, 6, x.c.gold),
  feather: (x) =>
    P("M-46 24C-44-10-6-38 48-40C40-2 4 24-32 20Z", x.c.white) +
    L("M-58 34C-40 14 0-14 46-38", x.c.slate, 2.4),
  penguin: (x) =>
    E(-12, 0, 11, 4, x.c.gold) +
    E(12, 0, 11, 4, x.c.gold) +
    P("M-28-30C-28-70-14-84 0-84C14-84 28-70 28-30C28-8 18 0 0 0C-18 0-28-8-28-30Z", x.c.ink) +
    P("M-18-28C-18-48-10-54 0-54C10-54 18-48 18-28C18-10 12-4 0-4C-12-4-18-10-18-28Z", x.c.snow) +
    P("M-12-64C-12-72-4-72 0-66C4-72 12-72 12-64C12-56 4-52 0-52C-4-52-12-56-12-64Z", x.c.snow) +
    O(-6, -65, 2, x.k("#22305A")) +
    O(6, -65, 2, x.k("#22305A")) +
    P("M-5-60H5L0-54Z", x.c.gold) +
    P("M0-108L13-80C6-84-6-84-13-80Z", x.c.coral) +
    O(0, -108, 5, x.c.gold),
  turtle: (x) =>
    P(
      "M-34-10C-56-8-70 4-72 16C-56 16-38 10-26 2ZM26-8C44-2 54 10 54 20C42 18 28 12 18 2Z",
      x.c.leafD,
    ) +
    E(-58, -26, 17, 12, x.c.leafD) +
    O(-64, -29, 2.4, "#22305A") +
    L("M-72-22Q-67-18-61-20", x.c.pineD, 2) +
    P("M-46-8C-44-42 44-46 50-6C30 4-26 4-46-8Z", x.c.pine) +
    P("M-20-32L0-38L18-32L14-16H-16ZM-40-14L-24-28L-20-14ZM44-14L26-28L20-14Z", x.c.leaf, 0.7),
  sprout: (x, t) => {
    const h = 24 + t * 96;
    let s = L(`M0 0C-3-${h * 0.4} 3-${h * 0.7} 0-${h}`, t > 0.6 ? x.c.trunk : x.c.pine, 4 + t * 7);
    const n = t > 0.6 ? 0 : 1 + Math.round(t * 3);
    for (let i = 0; i < n; i++) {
      const y = -h * (0.45 + (0.5 * i) / n);
      s += P(
        `M0 ${y}C-12 ${y - 4}-22 ${y - 14}-24 ${y - 26}C-10 ${y - 24} 0 ${y - 14} 0 ${y}ZM0 ${y - 5}C12 ${y - 9} 22 ${y - 19} 24 ${y - 31}C10 ${y - 29} 0 ${y - 19} 0 ${y - 5}Z`,
        i % 2 ? x.c.leaf : x.c.leafD,
      );
    }
    if (t > 0.6)
      s +=
        O(0, -h - 14, 36 * t, x.c.leafD) +
        O(-26, -h + 4, 26 * t, x.c.leafD) +
        O(26, -h + 4, 26 * t, x.c.leafD) +
        O(-8, -h - 22, 16, x.c.leaf);
    if (t > 0.9)
      s += [
        [-20, -h - 18],
        [12, -h - 34],
        [28, -h],
        [-4, -h + 4],
        [-34, -h + 10],
      ]
        .map((q) => O(q[0], q[1], 5, x.c.rose))
        .join("");
    return s;
  },
  bench: (x) =>
    R(-40, -46, 80, 7, 3, x.c.brown) +
    R(-40, -34, 80, 7, 3, x.c.brown) +
    R(-44, -20, 88, 7, 3, x.c.trunk) +
    L("M-34-14V0M34-14V0M-36-46V-20M36-46V-20", x.c.ink, 4),
  train: (x) =>
    R(-76, -30, 46, 26, 7, x.c.coral) +
    R(-26, -30, 46, 26, 5, x.c.cream) +
    R(24, -30, 46, 26, 5, x.c.teal) +
    [-68, -52, -18, -2, 32, 48]
      .map((q) => R(q, -24, 10, 9, 2, x.lit ? x.glow : x.c.seaL))
      .join("") +
    [-64, -42, -14, 8, 36, 58].map((q) => O(q, -2, 5, x.c.ink)).join(""),
};
const bunting = (x, y, dip, n, cols) => {
  let s = L(`M-10 ${y}Q195 ${y + dip * 2} 400 ${y}`, x.c.ink, 1.6, 0.5);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      px = -10 + 410 * t,
      py = y + dip * 4 * t * (1 - t);
    s += at(px, py, 1, P("M-13-1H13L0 24Z", cols[i % cols.length]), "sway");
  }
  return s;
};
const lights = (x, y, dip, n, lit = 1) => {
  const cols = ["#F6C667", "#F09C86", "#8FCFC2", "#C9B4EC"];
  let s = L(`M-10 ${y}Q195 ${y + dip * 2} 400 ${y}`, x.night ? "#8FA0D0" : x.c.ink, 1.5, 0.6);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      px = -10 + 410 * t,
      py = y + dip * 4 * t * (1 - t) + 7;
    const on = i / n < lit;
    s += (on ? O(px, py, 11, cols[i % 4], 0.22) : "") + O(px, py, 5, on ? cols[i % 4] : x.c.gray);
  }
  return s;
};
const burst = (cx, cy, r, col) => {
  let d = "";
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    d += `M${f1(cx + Math.cos(a) * r * 0.35)} ${f1(cy + Math.sin(a) * r * 0.35)}L${f1(cx + Math.cos(a) * r * (i % 2 ? 0.75 : 1))} ${f1(cy + Math.sin(a) * r * (i % 2 ? 0.75 : 1))}`;
  }
  return L(d, col, 2.6, 0.9);
};
const snow = (x, n = 34) => {
  const r = rand(x.seed + 5);
  return Array.from({ length: n }, () =>
    O(r() * 390, 200 + r() * 420, 1.4 + r() * 2, x.night ? "#E6ECFA" : "#FFFFFF", 0.9),
  ).join("");
};
// Past a wide page's edges the land is mirrored; what falls there falls its own way, or the
// picture folds down its middle. Kept off the edges, where a flake would be cut in half.
const fallSeed = (x) => x.seed + (x.beyond ? (x.left ? 211 : 307) : 0);
const fallAcross = (x, r) => (x.wide ? 5 + r() * 380 : r() * 390);
const rain = (x, n = 30, low = 633) => {
  const r = rand(fallSeed(x) + 9);
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = fallAcross(x, r),
      b = 390 + r() * (low - 403);
    // Turned back where the picture is mirrored, so all of it slants one way.
    d += `M${f1(a)} ${f1(b)}l${x.beyond ? 3 : -3} 13`;
  }
  return L(d, x.night ? "#8FA6DC" : x.c.slate, 2, 0.55);
};
// `behind`: what the town stands in front of, besides the sky.
const town = (x, base, cols, behind = []) => {
  const r = rand(x.seed + 31),
    lit = rand(x.seed + 97);
  let s = "",
    px = -12;
  while (px < 400) {
    const w = 30 + r() * 26,
      h = 34 + r() * 56,
      c = cols[Math.floor(r() * cols.length)];
    // In winter a wall parts from the snow, and the snowman before it, as well as the sky.
    const wall = standOut(c, [...skyBehind(x), ...behind, ...(x.ice ? ["#FFFFFF"] : [])]);
    s += SUP(R(px, base - h, w, h + 300, 2, wall));
    const top = base - h,
      cx = px + w / 2;
    // in winter the snow lies on the roofs as it does on the ground
    s +=
      r() < 0.6
        ? P(
            `M${f1(px - 3)} ${f1(top + 1)}L${f1(cx)} ${f1(top - 20)}L${f1(px + w + 3)} ${f1(top + 1)}Z`,
            x.c.coral,
          ) +
          (x.ice
            ? P(
                `M${f1(px - 3)} ${f1(top + 1)}L${f1(cx)} ${f1(top - 20)}L${f1(px + w + 3)} ${f1(top + 1)}L${f1(px + w - 4)} ${f1(top + 1)}L${f1(cx)} ${f1(top - 13)}L${f1(px + 4)} ${f1(top + 1)}Z`,
                x.c.snow,
              )
            : "")
        : x.ice
          ? R(px, top - 3, w, 6, 3, x.c.snow)
          : "";
    // A window on every floor the house has above the ground, spread across its width;
    // after dark some rooms are lit and some aren't.
    const across = w >= 44 ? 3 : 2,
      gap = (w - across * 7) / (across + 1);
    for (let y = top + 14; y + 10 <= base - 6; y += 20)
      for (let j = 0; j < across; j++)
        s += R(
          px + gap + j * (7 + gap),
          y,
          7,
          10,
          1.5,
          x.lit ? (lit() < 0.65 ? x.glow : mix(wall, "#141A33", 0.35)) : x.c.cream,
        );
    px += w + 2;
  }
  return s;
};
const hills3 = (x, a, b, d, y = 640) =>
  P(ridge(x.r, y, 22, 4), a) + P(ridge(x.r, y + 70, 18, 4), b) + P(ridge(x.r, y + 136, 14, 4), d);

const TYPES = [
  { id: "vacation", name: "Vacation", head: ["Enjoy your", "vacation, Nico!"] },
  { id: "off", name: "Day off", head: ["Enjoy your", "day off, Nico!"] },
  { id: "holiday", name: "Holiday", head: ["Enjoy your", "holiday, Nico!"] },
  { id: "pto", name: "Paid time off", head: ["Enjoy your time", "off, Nico!"] },
  { id: "sick", name: "Sick", head: ["Take care", "today, Nico"] },
  { id: "leave", name: "Leave", head: ["You're on", "leave, Nico"] },
  { id: "bereave", name: "Bereavement", head: ["Take the time", "you need, Nico"] },
  { id: "other", name: "Everything else", head: ["No shift", "today, Nico"] },
];
const flowers = (x, y0, y1, n, cols) => {
  const r = rand(x.seed + 21);
  return Array.from({ length: n }, () => {
    const py = y0 + r() * (y1 - y0),
      s = 0.6 + ((py - y0) / (y1 - y0)) * 0.7;
    return at(
      r() * 390,
      py,
      s,
      L("M0 0V14", x.c.pine, 2) + O(0, 0, 5, cols[Math.floor(r() * cols.length)]),
    );
  }).join("");
};
const mistBand = (x, y, o) =>
  E(120, y, 230, 26, x.c.snow, o) + E(320, y + 24, 200, 22, x.c.snow, o * 0.8);
const row = (x, fn, xs) => xs.map((q) => at(q[0], q[1], q[2], fn)).join("");
const WALL = {
  vacation: "#DCEDF4",
  off: "#FBEFD9",
  holiday: "#F4E4EC",
  pto: "#E3EFE0",
  sick: "#E6EAF3",
  leave: "#E2EBE5",
  bereave: "#E6E6F0",
  other: "#E7EBF4",
};

// ---- seasons: what the ground, the trees and the sky look like, by time of year
const YEAR = {
  spring: {
    leafL: "#DCEFC6",
    leaf: "#BEE0AA",
    leafD: "#93C596",
    crown: ["#F3BCCB", "#F7D3DC", "#A9D69B"],
  },
  summer: {
    leafL: "#CFE5B2",
    leaf: "#A7D095",
    leafD: "#79B384",
    crown: ["#7DB98A", "#8CC48F", "#6DAE84"],
  },
  fall: {
    // Autumn grass stays green, only duller and warmer; the color is in the trees.
    // Tan ground reads as a desert (owner, 2026-12-14).
    leafL: "#D6E4B2",
    leaf: "#B6D09A",
    leafD: "#96B784",
    crown: ["#E29A58", "#D8754C", "#E9BF5E"],
  },
  winter: {
    // Snow on the ground lies a shade bluer than snow itself, so a snowman,
    // a roof's snow or a white wall reads against it as it does outdoors.
    leafL: "#D6E1F2",
    leaf: "#C8D5EC",
    leafD: "#B2C3E2",
    crown: ["#DDE6F3"],
    sea: "#A9C6DC",
    seaD: "#82A6C9",
    seaL: "#CFE0EC",
  },
};
["crownA", "crownB", "crownC"].forEach((k) => LAND.add(k));
const SKIN = ["#F3CDB0", "#E2AE86", "#C58A62", "#9A6443", "#6E4630"];
const DAYSKY = {
  spring: ["#C9E0F7", "#E0EEFA", "#FBF3F3"],
  summer: ["#B9DAFB", "#D8EBFD", "#F2F8FE"],
  fall: ["#CFDDF1", "#EBE6E6", "#FBEBD6"],
  winter: ["#D2DEEF", "#E3EAF5", "#F4F6FB"],
};
const SUNS = {
  dawn: [92, 486, 34],
  day: {
    spring: [286, 338, 33],
    summer: [286, 312, 36],
    fall: [286, 356, 32],
    winter: [286, 392, 29],
  },
  evening: [300, 484, 36],
  night: [288, 338, 30],
};
function world(season, time, seed, wet, flipped) {
  const keep = {};
  for (const k in YEAR[season])
    if (k !== "crown") {
      keep[k] = C[k];
      C[k] = YEAR[season][k];
    }
  const cr = YEAR[season].crown;
  ["crownA", "crownB", "crownC"].forEach((k, i) => {
    C[k] = cr[i % cr.length];
  });
  // Winter's ground is snow, which keeps the evening's lilac.
  const x = setting(time, seed, season !== "winter");
  for (const k in keep) C[k] = keep[k];
  const p = time === "day" ? SUNS.day[season] : SUNS[time];
  const jr = rand(seed + 901),
    jx = time === "dawn" ? -30 + jr() * 70 : time === "evening" ? -50 + jr() * 70 : -50 + jr() * 80,
    jy = time === "night" ? -16 + jr() * 40 : -12 + jr() * 24;
  x.season = season;
  x.wet = wet;
  x.sunPos = [p[0] + jx, p[1] + jy, p[2]];
  x.sx = flipped ? 390 - x.sunPos[0] : x.sunPos[0];
  x.sh =
    (time === "dawn" ? 1 : time === "evening" ? -1 : time === "day" ? -0.25 : -0.2) *
    (flipped ? -1 : 1);
  x.skin = SKIN[Math.floor(x.r() * 5)];
  x.ice = season === "winter";
  x.frozen = x.ice;
  x.coat = [x.c.coral, x.c.teal, x.c.gold, x.c.plum][Math.floor(x.r() * 4)];
  x.water = x.ice ? x.k(x.night ? "#B9CBE6" : "#DCEAF6") : x.c.sea;
  x.waterL = x.ice ? x.k("#E9F2FA") : x.c.seaL;
  x.waterD = x.ice ? x.k("#CBDCEE") : x.c.seaD;
  return x;
}
const grey = {
  dawn: ["#C9CFDF", "#D9D9E2", "#E6E2E4"],
  day: ["#C6D0DE", "#D7DEE8", "#E8ECF1"],
  evening: ["#B3B6D0", "#CDC3D3", "#DFCFD2"],
  night: ["#172142", "#253257", "#3D4E7E"],
};
let heavens = function (x, id) {
  const sk =
    x.wet === "rain" || x.wet === "snow"
      ? grey[x.time]
      : x.time === "day"
        ? DAYSKY[x.season]
        : SKY[x.time];
  let s = `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk[0]}"/><stop offset=".45" stop-color="${sk[1]}"/><stop offset=".72" stop-color="${sk[2]}"/></linearGradient><rect width="390" height="844" fill="url(#${id})"/>`;
  if (x.wet === "rain" || x.wet === "snow") {
    const k = x.cloud;
    x.cloud = x.night ? "#4A5A8C" : x.time === "evening" ? "#C9B9CC" : "#B9C4D6";
    s +=
      cloud(x, -30, 300, 1.7, 0.9) +
      cloud(x, 90, 270, 1.9, 0.95, "drift2") +
      cloud(x, 230, 305, 1.6, 0.9);
    x.cloud = k;
    return s;
  }
  const [mx, my, mr] = x.sunPos;
  if (x.night) {
    const r = rand(x.seed + 77);
    for (let i = 0; i < 34; i++) {
      const a = r() * 390,
        b = i % 3 ? 232 + r() * 290 : 14 + r() * 40;
      if (Math.hypot(a - mx, b - my) > 56)
        s += O(a, b, r() < 0.3 ? 1.6 : 1, "#E6ECFA", f1(0.35 + r() * 0.5));
    }
    s += moon(x, mx, my);
  } else
    s += O(mx, my, mr * 2.6, x.sun, 0.12) + O(mx, my, mr * 1.7, x.sun, 0.16) + O(mx, my, mr, x.sun);
  if (x.wet === "clouds")
    s += cloud(x, 30, 300, 0.95, 0.85) + cloud(x, 170, 430, 0.75, 0.7, "drift2");
  return s;
};
// the sun or moon on the water, straight below it
const glint = (x, y0, y1) => {
  if (x.beyond) return "";
  if (x.wet === "rain" || x.wet === "snow" || x.frozen || x.sunHidden) return "";
  if (x.night && !moonShows(x.moonAge)) return "";
  let s = "";
  for (let i = 0, y = y0; y < y1; i++, y += 15)
    s += E(
      x.sx + (i % 2 ? 5 : -5),
      y,
      26 - i * 3 > 8 ? 26 - i * 3 : 8,
      1.9,
      x.sun,
      0.5 - i * 0.06 > 0.15 ? 0.5 - i * 0.06 : 0.15,
    );
  return s;
};
const shade = (x, px, py, w) =>
  E(
    px + x.sh * w * 0.7,
    py + 1,
    w * (1 + Math.abs(x.sh) * 0.55),
    Math.max(3, w * 0.12),
    "#16224C",
    x.night ? 0.22 : 0.13,
  );
const snowfall = (x, n = 44, low = 690) => {
  const r = rand(fallSeed(x) + 5);
  return Array.from({ length: n }, () =>
    O(
      fallAcross(x, r),
      360 + r() * (low - 360),
      1.3 + r() * 1.9,
      x.night ? "#E6ECFA" : "#FFFFFF",
      0.95,
    ),
  ).join("");
};
const leavesFalling = (x) => {
  const r = rand(fallSeed(x) + 15);
  return Array.from(
    { length: 9 },
    (_, i) =>
      `<g class="${i % 2 ? "bob" : "bob2"}">` +
      `<g transform="translate(${f1(x.wide ? 14 + r() * 362 : r() * 390)} ${f1(430 + r() * 230)}) rotate(${f1(r() * 180)})">` +
      E(0, 0, 5, 2.6, x.c["crown" + "ABC"[i % 3]]) +
      "</g></g>",
  ).join("");
};
// ---- trees that keep the season
T.tree = (x, v = 0) => {
  if (x.season === "winter")
    return (
      L(
        "M0 0V-44M0-24L-18-46M0-30L17-52M0-44L-8-66M0-44L9-68M-11-38L-24-42M9-42L22-44",
        x.c.trunk,
        4.4,
      ) +
      L("M-16-48L-6-36M15-55L5-40M-25-44L-14-41", x.c.snow, 2.4) +
      E(0, 0, 15, 3.4, x.c.snow)
    );
  const a = x.c["crown" + "ABC"[v % 3]],
    b = x.c["crown" + "ABC"[(v + 1) % 3]];
  return (
    R(-3.5, -30, 7, 30, 3, x.c.trunk) +
    O(0, -52, 25, a) +
    O(-17, -40, 17, a) +
    O(17, -40, 17, a) +
    O(-6, -58, 12, b, 0.8) +
    (x.season === "spring" && v % 3 < 2
      ? [
          [-18, -40],
          [8, -62],
          [16, -42],
          [-4, -38],
          [4, -50],
        ]
          .map((q) => O(q[0], q[1], 2.6, x.c.white, 0.9))
          .join("")
      : "") +
    (x.season === "fall" ? E(-6, 0, 20, 2.6, a, 0.8) : "")
  );
};
const pine0 = T.pine;
T.pine = (x, a) =>
  pine0(x, a) +
  (x.season === "winter"
    ? P("M0-74L9-58Q0-64-9-58Z", x.c.snow) +
      P("M-17-32Q-6-40 0-58Q6-40 17-32Q8-36 0-34Q-8-36-17-32Z", x.c.snow, 0.85) +
      P("M-22-15Q-8-24 0-40Q8-24 22-15Q10-20 0-17Q-10-20-22-15Z", x.c.snow, 0.85)
    : "");
const cabin0 = T.cabin;
T.cabin = (x) =>
  cabin0(x) +
  (x.season === "winter"
    ? P("M-43-35L0-73L43-35Q36-38 30-42L0-64L-30-42Q-36-38-43-35Z", x.c.snow)
    : "");
// ---- people, small, seen from a distance
const man = (x, o = {}) => {
  const coat = o.coat || x.coat,
    hair = ["#4A3A36", "#2E2A33", "#7A5640", "#B58A5A"][Math.floor(x.r() * 4)],
    w = x.ice;
  return (
    (o.sit
      ? L("M-2-15H13V0", x.c.ink, 5) + L("M2-15H17V0", x.c.ink, 5)
      : o.legs || L("M-4-1V-20M4-1V-20", x.c.ink, 5)) +
    P("M-9-17C-11-34-7-43 0-43C7-43 11-34 9-17Z", coat) +
    (o.arms || [])
      .map((q) => L(`M0-37L${q[0]} ${q[1]}`, coat, 4.6) + O(q[0], q[1], 2.7, x.k(x.skin)))
      .join("") +
    O(0, -51, 7.6, x.k(x.skin)) +
    (w
      ? P("M-8-52C-8-63 8-63 8-52Z", x.c.berry) +
        O(0, -62, 3, x.c.white) +
        L("M-6-43H6", x.c.gold, 4.4)
      : P("M-8-51C-9-62 9-62 8-51C4-56-4-56-8-51Z", x.k(hair)))
  );
};
// ---- more things
Object.assign(T, {
  // By day a contrail fades out behind it; at night only its lights show.
  plane2: (x) =>
    (x.night
      ? ""
      : `<linearGradient id="c${x.hid}" gradientUnits="userSpaceOnUse" x1="-46" y1="4" x2="-200" y2="12"><stop offset="0" stop-color="${x.cloud}" stop-opacity=".7"/><stop offset="1" stop-color="${x.cloud}" stop-opacity="0"/></linearGradient>` +
        L("M-200 12L-46 4", `url(#c${x.hid})`, 3)) +
    P("M-44 2C-30-8 20-12 36-10C46-9 46-2 36 0C20 3-30 8-44 2Z", x.c.white) +
    P("M-6-2L-26 22L-16 22L12-1Z", x.c.slateL) +
    P("M-40 0L-52-16L-44-17L-28-3Z", x.c.coral) +
    [0, 8, 16, 24].map((q) => O(q - 4, -6, 1.3, x.night ? x.glow : x.c.slateD)).join("") +
    (x.night
      ? O(-21, 21, 5, "#FF6B6B", 0.25) +
        O(-21, 21, 2, "#FF8A8A") +
        O(-49, -15, 4, "#FFFFFF", 0.3) +
        O(-49, -15, 1.6, "#FFFFFF")
      : ""),
  barn: (x) =>
    R(-38, -44, 76, 44, 2, x.c.berry) +
    P("M-44-42L-30-64L0-80L30-64L44-42Z", x.ice ? x.c.snow : x.c.ink) +
    R(-13, -28, 26, 28, 1, x.c.cream) +
    L("M-13-28L13 0M13-28L-13 0", x.c.berry, 2.4) +
    R(-7, -58, 14, 11, 2, x.lit ? x.glow : x.c.cream),
  van: (x) =>
    R(-58, -46, 112, 40, 11, x.c.teal) +
    P("M-58-28H54V-35C54-42 49-46 43-46H-47C-54-46-58-42-58-35Z", x.c.cream) +
    [-46, -22, 2].map((q) => R(q, -41, 19, 12, 3, x.lit ? x.glow : x.c.seaL)).join("") +
    P("M28-41H41C46-41 48-38 49-29H28Z", x.c.seaL) +
    O(-34, -6, 10, x.c.ink) +
    O(32, -6, 10, x.c.ink) +
    O(-34, -6, 4, x.c.gray) +
    O(32, -6, 4, x.c.gray) +
    R(-40, -58, 62, 10, 4, x.c.coral) +
    L("M-34-46V-50M14-46V-50", x.c.ink, 3),
  cart: (x) =>
    L("M0-34V-84", x.c.trunk, 3.4) +
    P("M-38-78C-30-102 30-102 38-78Z", x.c.coral) +
    P("M-13-78C-12-98 12-98 13-78Z", x.c.cream) +
    R(-34, -38, 68, 30, 5, x.c.cream) +
    R(-34, -38, 68, 9, 4, x.c.rose) +
    O(-20, -7, 9, x.c.ink) +
    O(20, -7, 9, x.c.ink) +
    O(-20, -7, 4, x.c.gold) +
    O(20, -7, 4, x.c.gold) +
    P("M-7-24H7L0-8Z", x.c.sandD) +
    O(0, -26, 6.5, x.c.coral),
  pumpkin: (x) =>
    E(-11, -14, 12, 14, x.c.coral) +
    E(11, -14, 12, 14, x.c.coral) +
    E(0, -14, 11, 15, x.k("#F3AC7B")) +
    L("M0-28Q1-35 6-37", x.c.pineD, 4),
  pumpkins: (x) =>
    shade(x, 0, 0, 46) +
    at(-34, -1, 0.8, T.pumpkin(x)) +
    at(26, -2, 1.35, T.pumpkin(x)) +
    at(-4, 2, 0.7, T.pumpkin(x)),
  squirrel: (x) => {
    const k = x.k("#C07F56");
    return (
      P("M12-2C44-2 46-40 26-58C40-60 60-34 48-6C40 6 20 4 12-2Z", k) +
      P("M-16 0C-18-20-8-34 4-34C16-34 20-14 16 0Z", k) +
      O(-8, -40, 11, k) +
      P("M-10-49L-8-58L-2-48Z", k) +
      O(-12, -42, 1.9, "#2E2430") +
      E(-2, -12, 7, 11, x.c.cream) +
      O(-16, -24, 5, x.c.trunk) +
      P("M-21-27Q-16-32-11-27Z", x.c.brown)
    );
  },
  mushrooms: (x) =>
    [
      [-20, 0, 0.8],
      [8, 0, 1.2],
      [30, 1, 0.6],
    ]
      .map((q) =>
        at(
          q[0],
          q[1],
          q[2],
          R(-5, -22, 10, 22, 4, x.c.cream) +
            P("M-19-20C-18-40 18-40 19-20Z", x.c.berry) +
            O(-8, -27, 2.8, x.c.white) +
            O(5, -30, 2.8, x.c.white) +
            O(11, -24, 2, x.c.white),
        ),
      )
      .join(""),
  castle: (x) =>
    R(-36, -26, 72, 26, 2, x.c.sandD) +
    [-36, 18]
      .map(
        (q) =>
          R(q, -42, 18, 42, 2, x.c.sandD) + P(`M${q - 2}-42L${q + 9}-58L${q + 20}-42Z`, x.c.brown),
      )
      .join("") +
    R(-10, -36, 20, 36, 2, x.c.sandD) +
    P("M-6 0V-10A6 6 0 0 1 6-10V0Z", x.c.brown) +
    L("M0-36V-58", x.c.trunk, 2) +
    P("M0-58L15-53L0-48Z", x.c.coral) +
    at(
      58,
      0,
      0.7,
      P("M-12-20H12L9 0H-9Z", x.c.teal) + L("M-12-20C-10-34 10-34 12-20", x.c.cream, 2.6),
    ),
  surf: (x) =>
    `<g transform="rotate(7)">` +
    P("M0-112C18-84 18-30 11 4H-11C-18-30-18-84 0-112Z", x.c.teal) +
    R(-2, -104, 4, 106, 2, x.c.cream) +
    P("M-15-62H15V-50H-15Z", x.c.coral) +
    "</g>" +
    E(0, 2, 24, 5, x.c.sandD),
  crab: (x) =>
    L("M-16-6L-28 2M-12-3L-20 6M16-6L28 2M12-3L20 6", x.c.coral, 3) +
    L("M-16-14L-28-26M16-14L28-26", x.c.coral, 4) +
    O(-30, -30, 7, x.c.coral) +
    O(30, -30, 7, x.c.coral) +
    E(0, -11, 21, 13, x.c.coral) +
    L("M-6-22V-29M6-22V-29", x.c.coral, 2.4) +
    O(-6, -30, 2.4, x.c.ink) +
    O(6, -30, 2.4, x.c.ink),
  doe: (x) => {
    const k = x.k("#CBA07E");
    return (
      L("M-18-4V24M-10-4V24M18-4V24M26-6V24", k, 4.4) +
      P("M-26-26C-24-36 8-32 28-28C36-24 32-2 26-2H-18C-26-2-28-14-26-26Z", k) +
      P("M-26-24L-36-58L-24-58L-8-30Z", k) +
      E(-34, -62, 13, 8, k) +
      E(-20, -68, 9, 4, k) +
      O(-38, -64, 1.9, "#2E2430") +
      (x.season === "spring" || x.season === "summer"
        ? [
            [-6, -24],
            [6, -22],
            [0, -16],
            [16, -20],
            [10, -14],
          ]
            .map((q) => O(q[0], q[1], 1.9, x.c.cream))
            .join("")
        : "") +
      E(32, -24, 5, 4, x.c.cream)
    );
  },
  lamb: (x, s) =>
    L("M-12-6V2M-4-6V2M10-6V2M16-6V2", x.k("#5F6482"), 3.6) +
    [
      [-12, -18, 10],
      [0, -22, 11],
      [12, -18, 10],
      [0, -12, 13],
    ]
      .map((q) => O(q[0], q[1], q[2], x.night ? x.c.snow : "#FBFBFF"))
      .join("") +
    E(-24, -18, 7, 9, x.k("#5F6482")) +
    E(-30, -23, 4, 2.6, x.k("#5F6482")),
  butterfly: (x, a) =>
    `<g transform="rotate(-18)">` +
    E(-7, -6, 7, 9, a) +
    E(7, -6, 7, 9, a) +
    E(-5, 5, 5, 6, a, 0.85) +
    E(5, 5, 5, 6, a, 0.85) +
    R(-1.4, -9, 2.8, 17, 1.4, x.c.ink) +
    "</g>",
  bench: (x) =>
    R(-40, -44, 80, 6, 3, x.c.brown) +
    R(-40, -33, 80, 6, 3, x.c.brown) +
    R(-42, -21, 84, 6, 3, x.c.brown) +
    L("M-34-16V0M34-16V0M-36-44V-18M36-44V-18", x.c.trunk, 4) +
    (x.ice ? R(-42, -24, 84, 5, 2.5, x.c.snow) : ""),
  sled: (x) =>
    L("M-34 0H30Q40 0 40-10", x.c.trunk, 3.4) +
    R(-32, -12, 62, 6, 3, x.c.coral) +
    L("M-20-7V0M18-7V0", x.c.trunk, 3) +
    at(-2, 5, 1, man(x, { legs: L("M0-19H24", x.c.ink, 5), arms: [[22, -18]] })),
  frog: (x) =>
    E(0, 2, 36, 7, x.c.pine) +
    E(0, -10, 19, 12, x.k("#86BF7D")) +
    O(-9, -22, 6, x.k("#86BF7D")) +
    O(9, -22, 6, x.k("#86BF7D")) +
    O(-9, -23, 2.4, "#22305A") +
    O(9, -23, 2.4, "#22305A") +
    L("M-8-10Q0-5 8-10", x.c.pineD, 2) +
    E(-18, -3, 9, 5, x.k("#86BF7D")) +
    E(18, -3, 9, 5, x.k("#86BF7D")),
  tulips: (x) =>
    [-30, -18, -6, 6, 18, 30]
      .map((q, i) =>
        at(
          q,
          (i % 2) * 3,
          1,
          L("M0 0V-24", x.c.pine, 2.6) +
            P("M0-4C8-8 10-14 10-20C4-16 0-10 0-4Z", x.c.leafD) +
            P(
              "M-7-34L-4-29L0-36L4-29L7-34V-25C7-19-7-19-7-25Z",
              [x.c.coral, x.c.gold, x.c.rose][i % 3],
            ),
        ),
      )
      .join(""),
  sunflowers: (x) =>
    [
      [-34, 0.9],
      [-8, 1.2],
      [20, 1],
      [42, 0.8],
    ]
      .map((q) =>
        at(
          q[0],
          2,
          q[1],
          L("M0 0C2-24-2-44 0-66", x.c.pineD, 4) +
            E(-10, -28, 11, 5, x.c.leafD) +
            E(10, -38, 11, 5, x.c.leafD) +
            Array.from(
              { length: 10 },
              (_, i) =>
                `<g transform="translate(0 -70) rotate(${i * 36})">` +
                E(0, -14, 4.4, 9, x.c.gold) +
                "</g>",
            ).join("") +
            O(0, -70, 9, x.c.trunk),
        ),
      )
      .join(""),
  can: (x) =>
    R(-18, -26, 32, 26, 4, x.c.teal) +
    L("M14-8L34-26", x.c.teal, 6) +
    P("M30-31L40-22L41-30Z", x.c.teal) +
    L("M-16-22C-30-30-18-44 8-28", x.c.teal, 3.6),
  campfire: (x) => L("M0-26C-5-40 6-52 0-66", x.cloud, 5, 0.4) + T.fire(x),
  igloo: (x) => "",
});
// the same line held at both ends, by posts in the ground
const held = (x, fn) =>
  L("M24 664V372M366 664V372", x.c.trunk, 6) +
  O(24, 370, 5, x.c.gold) +
  O(366, 370, 5, x.c.gold) +
  fn;
const bunt2 = (x) => {
  let s = L("M24 380Q195 452 366 380", x.c.ink, 1.6, 0.6);
  const cs = [x.c.coral, x.c.gold, x.c.teal, x.c.plum];
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9,
      px = 24 + 342 * t,
      py = 380 + 72 * 2 * t * (1 - t);
    s += at(px, py, 1, P("M-12-1H12L0 22Z", cs[i % 4]), "sway0");
  }
  return s;
};
const light2 = (x) => {
  const cs = ["#F6C667", "#F09C86", "#8FCFC2", "#C9B4EC"];
  let s = L("M24 380Q195 452 366 380", x.night ? "#8FA0D0" : x.c.ink, 1.5, 0.6);
  const lit = x.time !== "day";
  for (let i = 0; i < 14; i++) {
    const t = (i + 0.5) / 14,
      px = 24 + 342 * t,
      py = 387 + 144 * t * (1 - t);
    s += (lit ? O(px, py, 11, cs[i % 4], 0.26) : "") + O(px, py, 5, cs[i % 4]);
  }
  return s;
};
// ---- the land. g, w and a are where something can stand, float or fly
const TERR = {
  beach: {
    n: "the beach",
    h: ["sand", "sea"],
    s: "puf",
    g: [228, 668, 1],
    w: [130, 566, 0.8],
    a: [190, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(wave(508, 2, 5, 0), x.waterL) +
      glint(x, 516, 548) +
      P(wave(548, 3, 4, 1), x.water) +
      w +
      P(wave(574, 4, 4, 0), x.water) +
      P("M-10 630C90 594 250 592 400 618V860H-10Z", x.c.cream) +
      P("M-10 650C90 612 250 608 400 634V860H-10Z", x.c.sand) +
      g,
  },
  palms: {
    n: "palm trees by the sea",
    h: ["sand", "sea"],
    s: "puf",
    g: [262, 670, 0.95],
    w: [230, 566, 0.75],
    a: [200, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(wave(512, 2, 5, 0), x.waterL) +
      glint(x, 520, 548) +
      P(wave(550, 3, 4, 1), x.water) +
      w +
      P(wave(574, 4, 4, 0), x.water) +
      P("M-10 630C90 596 250 594 400 620V860H-10Z", x.c.cream) +
      P("M-10 650C90 614 250 610 400 636V860H-10Z", x.c.sand) +
      shade(x, 52, 664, 30) +
      `<g class="sway">` +
      at(52, 664, 1.7, T.palm(x)) +
      "</g>" +
      at(112, 650, 1.1, T.palm(x), "sway") +
      g,
  },
  harbor: {
    n: "a lighthouse",
    h: ["sea"],
    s: "pufw",
    w: [108, 612, 1],
    a: [150, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 522, 7, 3), x.c.slateL) +
      P(wave(546, 3, 5, 0), x.waterL) +
      glint(x, 552, 600) +
      P("M400 520C330 520 290 548 262 590L250 660H400Z", x.c.leaf) +
      P("M400 548C340 552 300 580 268 640L400 660Z", x.c.leafD) +
      at(328, 536, 1.5, T.lighthouse(x)) +
      (x.lit ? beam(x, 318, 408) : "") +
      P(wave(600, 4, 4, 0), x.water) +
      w +
      P(wave(620, 5, 4, 1), x.water) +
      P(wave(668, 6, 3, 0), x.waterD),
  },
  dunes: {
    n: "the dunes",
    h: ["sand"],
    s: "puf",
    g: [190, 670, 1],
    a: [180, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(wave(540, 2, 5, 0), x.waterL) +
      glint(x, 548, 580) +
      P("M-10 600C90 540 190 560 260 600C320 630 360 620 400 600V860H-10Z", x.c.sand) +
      P("M-10 672C120 620 260 652 400 640V860H-10Z", x.c.sandD) +
      [40, 64, 322, 346]
        .map(
          (q, i) =>
            `<g class="sway">` +
            L(
              `M${q} ${640}C${q} 616 ${q + 6} 606 ${q + 14} 598M${q} 640C${q} 620 ${q - 6} 610 ${q - 12} 606`,
              x.c.pine,
              2.6,
            ) +
            "</g>",
        )
        .join("") +
      g,
  },
  lake: {
    n: "a mountain lake",
    h: ["fresh", "lake"],
    s: "pufw",
    w: [186, 640, 1],
    a: [190, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P("M-20 548L66 440L150 530L262 428L410 548Z", x.c.slate) +
      P("M66 440L92 472L74 468L62 482L48 464Z", x.c.snow) +
      P("M262 428L300 470L276 464L256 484L232 456Z", x.c.snow) +
      row(x, T.pine(x), [
        [14, 554, 1],
        [44, 556, 0.8],
        [352, 556, 0.9],
        [382, 554, 1.1],
      ]) +
      P("M-10 550H400V860H-10Z", x.waterL) +
      P("M-20 550H410L262 648L150 566L66 640Z", x.c.slate, 0.22) +
      glint(x, 560, 620) +
      P(wave(612, x.ice ? 0 : 2, 4, 1), x.water) +
      (x.ice ? L("M40 640L110 632L150 646M250 620L320 634", x.c.white, 1.6, 0.8) : "") +
      w +
      P(wave(652, x.ice ? 0 : 3, 3, 0), x.water, x.ice ? 0 : 1) +
      P(ridge(x.r, 688, 5, 3), x.c.leaf),
  },
  pond: {
    n: "the pond",
    h: ["fresh", "pond"],
    s: "pufw",
    w: [190, 640, 0.95],
    a: [200, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 556, 14, 3), x.c.leafL) +
      at(64, 588, 1.35, T.tree(x, 0)) +
      at(344, 592, 1.6, T.tree(x, 1)) +
      P(ridge(x.r, 586, 6, 3), x.c.leaf) +
      lone(
        x,
        E(195, 640, 186, 44, x.c.leafD) +
          E(195, 638, 178, 39, x.water) +
          (x.ice ? L("M90 636L150 628M230 650L300 640", x.c.white, 1.6, 0.8) : ""),
      ) +
      w +
      lone(
        x,
        [
          [26, 664],
          [36, 668],
          [356, 666],
          [368, 662],
        ]
          .map(
            (q) =>
              L(`M${q[0]} ${q[1]}V${q[1] - 44}`, x.c.pine, 2.6) +
              R(q[0] - 3, q[1] - 56, 6, 20, 3, x.c.trunk),
          )
          .join(""),
      ) +
      P(ridge(x.r, 692, 4, 3), x.c.leaf),
  },
  hills: {
    n: "the hills",
    h: ["grass"],
    s: "pufw",
    g: [200, 668, 1],
    a: [190, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 540, 24, 4), x.c.slateL) +
      P(ridge(x.r, 580, 16, 3), x.c.leafL) +
      row(x, T.tree(x, 1), [
        [46, 604, 0.6],
        [70, 608, 0.5],
      ]) +
      P(ridge(x.r, 634, 10, 3), x.c.leaf) +
      g +
      P(ridge(x.r, 694, 4, 3), x.c.leafD),
  },
  meadow: {
    n: "the meadow",
    h: ["grass"],
    s: "puf",
    g: [200, 672, 1],
    a: [190, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 560, 16, 3), x.c.leafL) +
      P(ridge(x.r, 612, 8, 3), x.c.leaf) +
      flowers(
        x,
        618,
        656,
        x.season === "fall" ? 14 : 40,
        x.season === "spring"
          ? [x.c.white, x.c.gold, x.c.rose, x.c.lilac]
          : x.season === "summer"
            ? [x.c.coral, x.c.white, x.c.gold]
            : [x.c.sandD, x.c.coral],
      ) +
      g +
      flowers(x, 676, 690, x.season === "fall" ? 3 : 10, [x.c.white, x.c.gold]),
  },
  woods: {
    n: "the woods",
    h: ["grass", "woods"],
    s: "pufw",
    g: [205, 674, 1],
    a: [190, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 500, 20, 3), x.c.slateL) +
      Array.from({ length: 9 }, (_, i) =>
        at(-8 + i * 50 + x.r() * 16, 572 + x.r() * 8, 1.15 + x.r() * 0.3, T.pine(x, x.c.pine)),
      ).join("") +
      P(ridge(x.r, 566, 6, 3), x.c.pine, x.ice ? 0 : 1) +
      P(ridge(x.r, 580, 5, 3), x.c.leafL) +
      row(x, T.pine(x, x.c.pineD), [
        [20, 640, 2],
        [372, 644, 2.2],
      ]) +
      at(330, 634, 1.4, T.tree(x, 2)) +
      P(ridge(x.r, 638, 6, 3), x.c.leaf) +
      g,
  },
  cabin: {
    n: "a cabin",
    h: ["grass", "woods"],
    s: "pufw",
    g: [280, 674, 0.9],
    a: [230, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 520, 22, 3), x.c.slateL) +
      P(ridge(x.r, 584, 12, 3), x.c.leafL) +
      row(x, T.pine(x), [
        [34, 626, 1.5],
        [190, 620, 1.1],
        [356, 620, 1.5],
      ]) +
      lone(
        x,
        shade(x, 112, 638, 46) + at(148, 546, 1, T.smoke(x), "bob") + at(112, 638, 1.3, T.cabin(x)),
      ) +
      P(ridge(x.r, 644, 6, 3), x.c.leaf) +
      g,
  },
  river: {
    n: "the river",
    h: ["grass"],
    s: "pufw",
    g: [316, 672, 0.9],
    a: [190, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P("M-10 560L70 440L140 520L220 420L320 540L400 460V860H-10Z", x.c.slateL) +
      P(ridge(x.r, 560, 16, 4), x.c.leafL) +
      P(ridge(x.r, 606, 8, 3), x.c.leaf) +
      lone(
        x,
        P(
          "M206 606C250 622 160 640 186 668C212 704 300 720 240 860H50C112 760 124 690 134 660C146 628 196 622 192 606Z",
          x.water,
        ),
      ) +
      at(46, 650, 1.4, T.tree(x, 0)) +
      at(88, 656, 1, T.tree(x, 1)) +
      g,
  },
  farm: {
    n: "the farm",
    h: ["grass"],
    s: "pufw",
    g: [200, 674, 0.95],
    a: [200, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 556, 16, 3), x.c.leafL) +
      lone(x, at(312, 588, 1.1, T.mill(x)) + shade(x, 92, 618, 44) + at(92, 618, 1.2, T.barn(x))) +
      P(ridge(x.r, 616, 6, 3), x.c.leaf) +
      [0, 1, 2, 3, 4, 5, 6].map((i) => R(8 + i * 62, 628, 7, 30, 3, fence(x))).join("") +
      R(-10, 634, 420, 5, 2.5, fence(x)) +
      R(-10, 646, 420, 5, 2.5, fence(x)) +
      P(ridge(x.r, 662, 4, 3), x.c.leaf) +
      g,
  },
  orchard: {
    n: "the orchard",
    h: ["grass"],
    s: "pufw",
    g: [200, 676, 0.9],
    a: [200, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 560, 14, 3), x.c.leafL) +
      row(x, T.tree(x, 0), [
        [40, 600, 0.9],
        [110, 598, 0.9],
        [180, 600, 0.9],
        [250, 598, 0.9],
        [320, 600, 0.9],
        [386, 598, 0.9],
      ]) +
      P(ridge(x.r, 606, 5, 3), x.c.leaf) +
      [
        [36, 660, 1.6],
        [330, 660, 1.7],
      ]
        .map(
          (q) =>
            shade(x, q[0], q[1], 26) +
            at(
              q[0],
              q[1],
              q[2],
              T.tree(x, 0) +
                (x.season === "fall"
                  ? [
                      [-16, -38],
                      [6, -60],
                      [16, -40],
                      [0, -44],
                    ]
                      .map((d) => O(d[0], d[1], 3.6, x.c.berry))
                      .join("")
                  : ""),
            ),
        )
        .join("") +
      g,
  },
  village: {
    n: "the village",
    h: ["grass", "town"],
    s: "pufw",
    g: [200, 676, 0.95],
    a: [200, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 540, 14, 3), x.c.slateL) +
      town(x, 620, [x.c.peach, x.c.slateL, x.c.cream, x.c.rose], [x.c.slateL]) +
      P(ridge(x.r, 632, 5, 3), x.c.leaf) +
      row(x, T.tree(x, 1), [
        [22, 656, 1],
        [372, 656, 1.1],
      ]) +
      P(ridge(x.r, 652, 3, 3), x.c.leaf) +
      g,
  },
  desert: {
    n: "the desert",
    h: ["desert"],
    s: "pfw",
    g: [170, 670, 1],
    a: [200, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P("M-10 560V510H70L84 560H180L196 490H290L306 560H400V860H-10Z", x.c.peach) +
      P("M-10 606C80 550 150 556 220 596C290 630 340 606 400 580V860H-10Z", x.c.sandD) +
      shade(x, 318, 642, 14) +
      at(318, 642, 1.4, T.cactus(x)) +
      at(60, 630, 0.8, T.cactus(x)) +
      P("M-10 660C120 616 220 644 400 632V860H-10Z", x.c.sand) +
      g,
  },
  slopes: {
    n: "the slopes",
    h: ["slope"],
    s: "w",
    g: [200, 640, 1],
    a: [200, 380, 0.8],
    draw: (x, w, g, a) =>
      a +
      P("M-30 620L110 400L200 520L300 430L420 620V860H-30Z", x.c.slateL) +
      P("M110 400L146 448L120 440L104 462L80 442Z", x.c.snow) +
      // The slope everyone stands on starts in front of the mountain, never against a pale sky.
      P("M-10 584C100 600 260 640 400 660V860H-10Z", x.c.leaf) +
      row(x, T.pine(x), [
        [24, 548, 1.2],
        [60, 562, 0.9],
        [300, 636, 1.1],
        [350, 648, 1.5],
      ]) +
      P("M-10 600C120 632 260 676 400 690V860H-10Z", x.c.leafD, 0.55) +
      g,
  },
  fields: {
    n: "the fields",
    h: ["rows"],
    s: "pufw",
    g: [310, 570, 0.1],
    a: [170, 400, 1],
    draw: (x, w, g, a) => {
      const k = {
        spring: ["coral", "gold", "rose", "plum"],
        summer: ["plum", "lilac"],
        fall: ["sandD", "gold", "sand"],
        winter: ["snow", "leaf"],
      }[x.season];
      return (
        a +
        P(ridge(x.r, 530, 14, 3), x.c.slateL) +
        lone(x, at(300, 572, 1.15, T.mill(x))) +
        at(70, 568, 0.9, T.tree(x, 1)) +
        P("M-10 566C120 550 270 554 400 566V860H-10Z", x.c.leafL) +
        [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]
          .map((i) =>
            P(
              `M${195 + i * 15} 566L${195 + i * 66 - 20} 860H${195 + i * 66 + 20}L${195 + i * 15 + 4} 566Z`,
              // Under the moon the rows dim with the land around them.
              x.night
                ? mix(x.c[k[(i + 6) % k.length]], x.c.leafL, 0.55)
                : x.c[k[(i + 6) % k.length]],
            ),
          )
          .join("")
      );
    },
  },
  clouds: {
    n: "the clouds",
    h: ["sky"],
    s: "pufw",
    a: [190, 400, 1.1],
    draw: (x, w, g, a) =>
      [
        [-40, 520, 1.8],
        [150, 500, 1.7],
        [270, 540, 1.9],
      ]
        .map((q) => cloud(x, ...q, 0.75))
        .join("") +
      a +
      [
        [-60, 590, 2.3],
        [110, 600, 2.5],
        [250, 580, 2],
      ]
        .map((q, i) => cloud(x, ...q, 0.9, i % 2 ? "drift" : "drift2"))
        .join("") +
      P(wave(676, 14, 3, 0), mix(x.cloud, x.c.slate, 0.35)),
  },
  garden: {
    n: "the garden",
    h: ["grass"],
    s: "pufw",
    g: [210, 676, 1],
    a: [200, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 570, 10, 3), x.c.leafL) +
      at(330, 636, 2, T.tree(x, 0)) +
      at(44, 620, 1.2, T.tree(x, 1)) +
      Array.from({ length: 14 }, (_, i) =>
        P(`M${i * 30 - 8} 640V604L${i * 30 + 3} 594L${i * 30 + 14} 604V640Z`, fence(x)),
      ).join("") +
      R(-10, 612, 420, 6, 3, fence(x)) +
      P(ridge(x.r, 634, 4, 3), x.c.leaf) +
      (x.ice
        ? ""
        : flowers(
            x,
            642,
            656,
            x.season === "fall" ? 8 : 22,
            x.season === "fall" ? [x.c.gold, x.c.coral] : [x.c.rose, x.c.white, x.c.gold],
          )) +
      g,
  },
};
// ---- what is there. k: stands (g), floats (w), flies (a). on: where it can be. t: d(awn) y(day) e(vening) n(ight)
const gull = (x, cx, cy, s) => bird(cx, cy, s, x.night ? "#A9B8E0" : x.c.ink);
const SUBJ = {
  none: { n: "", k: "-", on: "*", s: "pufw", t: "dyen", d: () => "" },
  kite: {
    n: "a kite",
    k: "g",
    on: ["grass", "sand"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) => {
      const kx = px + 96,
        ky = 410,
        hx = px - 70 + 15 * 1.05,
        hy = py - 50;
      return (
        shade(x, px - 70, py, 13) +
        L(
          `M${hx} ${hy}Q${(hx + kx) / 2 + 26} ${(hy + ky) / 2 + 34} ${kx - 6} ${ky + 6}`,
          x.c.ink,
          1.3,
          0.7,
        ) +
        at(
          px - 70,
          py,
          1.05,
          man(x, {
            arms: [
              [15, -48],
              [10, -40],
            ],
          }),
        ) +
        `<g class="sway0">` +
        at(
          kx,
          ky,
          0.85,
          `<g transform="rotate(24)">` +
            P("M0-42L26-6L0 34L-26-6Z", x.c.coral) +
            P("M0-42L26-6H0Z", x.c.gold) +
            P("M0 34L-26-6H0Z", x.c.peach) +
            "</g>" +
            L("M-14 31C-4 50 14 50 22 66C30 82 48 80 58 94", x.c.ink, 1.6, 0.6) +
            [
              [4, 48],
              [25, 70],
              [46, 84],
            ]
              .map((q, i) =>
                P(
                  `M${q[0] - 7} ${q[1] - 4}L${q[0] + 7} ${q[1] + 5}V${q[1] - 4}L${q[0] - 7} ${q[1] + 5}Z`,
                  i % 2 ? x.c.gold : x.c.teal,
                ),
              )
              .join(""),
        ) +
        "</g>"
      );
    },
  },
  bike: {
    n: "a bike",
    k: "g",
    on: ["grass", "sand"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px, py, 60) + at(px, py, s * 1.05, L("M0-22L9 0", x.c.ink, 3) + T.bike(x)),
  },
  hammock: {
    n: "a hammock",
    k: "g",
    on: ["grass"],
    s: "pu",
    t: "dyen",
    d: (x, px, py) =>
      shade(x, 195 - 118, py, 30) +
      shade(x, 195 + 118, py, 30) +
      at(
        195,
        py,
        1.4,
        R(-88.5, -48, 9, 48, 3, x.c.trunk) +
          R(79.5, -48, 9, 48, 3, x.c.trunk) +
          at(-84, -44, 1.25, T.tree(x, 0)) +
          at(84, -44, 1.25, T.tree(x, 2)) +
          P("M-80-42C-40-22 40-22 80-42C44-28 40-20 0-20C-40-20-44-28-80-42Z", x.c.coral) +
          L("M-82-42C-40-24 40-24 82-42", x.c.cream, 3) +
          E(-28, -30, 15, 6, x.c.cream),
      ),
  },
  swing: {
    n: "a tree swing",
    k: "g",
    on: ["grass"],
    s: "puf",
    t: "dyen",
    d: (x, px, py) => {
      const m = 2.5,
        c = x.c.crownA;
      return (
        shade(x, px + 40, py, 44) +
        R(px + 52, py - 150, 17, 150, 5, x.c.trunk) +
        L(
          `M${px + 60} ${py - 112}C${px + 20} ${py - 126} ${px - 20} ${py - 124} ${px - 66} ${py - 120}`,
          x.c.trunk,
          9,
        ) +
        `<g class="swing" style="transform-origin:${px - 30}px ${py - 122}px">` +
        L(`M${px - 44} ${py - 122}V${py - 26}M${px - 16} ${py - 123}V${py - 26}`, x.c.brown, 2.4) +
        R(px - 50, py - 28, 40, 6, 3, x.c.coral) +
        "</g>" +
        [
          [60, -176, 58],
          [10, -158, 42],
          [112, -156, 44],
          [-40, -146, 32],
          [60, -140, 44],
        ]
          .map((q) => O(px + q[0], py + q[1], q[2], c))
          .join("") +
        O(px + 44, py - 196, 26, x.c.crownB, 0.8)
      );
    },
  },
  picnic: {
    n: "a picnic",
    k: "g",
    on: ["grass"],
    s: "pu",
    t: "dye",
    d: (x, px, py, s) => at(px, py, s, T.picnic(x)),
  },
  catnap: {
    n: "a napping cat",
    k: "g",
    on: ["grass", "sand"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) =>
      shade(x, px, py, 50) +
      at(px, py, s * 1.3, T.cat(x, x.k(["#E8B487", "#8E8A9C", "#F3E6DC"][x.seed % 3]))),
  },
  dogwalk: {
    n: "a dog walk",
    k: "g",
    on: ["grass", "sand"],
    s: "pufw",
    t: "dyen",
    // on an arched deck each stands where the deck is under them; the dog by its outer paw,
    // where the deck is lower
    d: (x, px, py, s) => {
      const my = x.floor ? x.floor(px - 40) : py,
        dy = x.floor ? x.floor(px + 60) : py;
      return (
        shade(x, px - 40, my, 14) +
        shade(x, px + 50, dy, 24) +
        L(`M${px - 24} ${my - 38}Q${px + 10} ${dy - 14} ${px + 42} ${dy - 32}`, x.c.berry, 2) +
        at(px - 40, my, 1.15, man(x, { arms: [[14, -33]] })) +
        at(px + 50, dy, 0.72, `<g transform="scale(-1 1)">${T.dog(x)}</g>`)
      );
    },
  },
  reader: {
    n: "a bench and a book",
    k: "g",
    on: ["grass", "sand"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) =>
      shade(x, px, py, 46) +
      at(px, py, 1.15, T.bench(x)) +
      at(
        px - 14,
        py - 8,
        1.05,
        man(x, { sit: 1, arms: [[13, -26]] }) + P("M8-34L20-38V-26L8-22Z", x.c.cream),
      ),
  },
  cart: {
    n: "an ice cream cart",
    k: "g",
    on: ["grass", "sand"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) => shade(x, px, py, 36) + at(px, py, s * 1.25, T.cart(x)),
  },
  leaves: {
    n: "a leaf pile",
    k: "g",
    on: ["grass"],
    s: "f",
    t: "dye",
    d: (x, px, py, s) =>
      shade(x, px, py, 50) +
      P(
        `M${px - 60} ${py + 2}C${px - 44} ${py - 52} ${px + 30} ${py - 58} ${px + 60} ${py + 2}Z`,
        x.c.crownA,
      ) +
      Array.from({ length: 26 }, () => {
        const a = x.r() * 2 - 1,
          b = x.r();
        return (
          `<g transform="translate(${f1(px + a * 54 * (1 - b * 0.6))} ${f1(py - b * 40)}) rotate(${f1(x.r() * 180)})">` +
          E(0, 0, 7, 3.6, x.c["crown" + "ABC"[Math.floor(x.r() * 3)]]) +
          "</g>"
        );
      }).join("") +
      at(
        px - 84,
        py,
        1.1,
        man(x, {
          arms: [
            [15, -28],
            [12, -34],
          ],
        }),
      ) +
      L(`M${px - 76} ${py - 48}L${px - 50} ${py}M${px - 58} ${py}H${px - 42}`, x.c.trunk, 3) +
      leavesFalling(x),
  },
  pumpkins: {
    n: "pumpkins",
    k: "g",
    on: ["grass"],
    s: "f",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.2, T.pumpkins(x)),
  },
  squirrel: {
    n: "a squirrel",
    k: "g",
    on: ["grass"],
    s: "f",
    t: "dye",
    d: (x, px, py, s) => shade(x, px + 8, py, 28) + at(px, py, s * 1.15, T.squirrel(x)),
  },
  mushrooms: {
    n: "mushrooms",
    k: "g",
    on: ["woods"],
    s: "f",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.2, T.mushrooms(x)),
  },
  snowman: {
    n: "a snowman",
    k: "g",
    on: ["grass"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px, py, 28) +
      at(px, py, s * 1.15, L("M-24-34L-46-52M24-34L46-50", x.c.trunk, 3) + T.snowman(x)),
  },
  sled: {
    n: "a sled",
    k: "g",
    on: ["slope"],
    s: "w",
    t: "dye",
    d: (x, px, py, s) =>
      `<g transform="translate(${px} ${py}) rotate(14) scale(1.2)">${T.sled(x)}</g>` +
      L(`M${px - 190} ${py - 46}L${px - 44} ${py - 8}`, x.c.slateL, 2.4, 0.8),
  },
  skier: {
    n: "a skier",
    k: "g",
    on: ["slope"],
    s: "w",
    t: "dye",
    d: (x, px, py, s) =>
      L(
        `M${px - 200} ${py - 52}Q${px - 110} ${py - 46} ${px - 30} ${py - 6}`,
        x.c.slateL,
        2.4,
        0.8,
      ) +
      `<g transform="translate(${px} ${py}) rotate(14) scale(1.2)">` +
      L("M-32 2H30Q36 2 39-4", x.c.coral, 3.4) +
      L("M-18-16L-26 2M16-20L4 2", x.c.slateD, 2.4) +
      `<g transform="rotate(10)">${man(x, {
        arms: [
          [-18, -20],
          [16, -24],
        ],
        legs: L("M-4-18L4-9L-2 0M4-18L10-9L5 0", x.c.ink, 5),
      })}</g></g>`,
  },
  skater: {
    n: "an ice skater",
    k: "w",
    on: ["fresh"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) =>
      E(px, py + 2, 20, 3, "#16224C", 0.12) +
      L(`M${px - 96} ${py + 8}Q${px - 40} ${py + 22} ${px - 4} ${py + 3}`, x.c.white, 2, 0.9) +
      at(
        px,
        py,
        1.2,
        man(x, {
          arms: [
            [-20, -38],
            [20, -42],
          ],
          legs: L("M-2-18L1 0M2-18L-20-8", x.c.ink, 5) + L("M-6 2H8M-28-9L-16-4", x.c.slateD, 2.4),
        }),
      ),
  },
  tent: {
    n: "a tent and a fire",
    k: "g",
    on: ["grass", "desert"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px - 22, py, 52) +
      at(px - 22, py, s * 1.15, T.tent(x)) +
      at(px + 62, py + 6, 1, T.campfire(x), "glow0"),
  },
  van: {
    n: "a camper van",
    k: "g",
    on: ["grass", "sand", "desert"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 56) + at(px, py, s * 1.1, T.van(x)),
  },
  parasol: {
    n: "a parasol",
    k: "g",
    on: ["sand"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) => shade(x, px + 20, py + 2, 54) + at(px, py, s * 1.15, T.umbrella(x)),
  },
  castle: {
    n: "a sandcastle",
    k: "g",
    on: ["sand"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) => shade(x, px, py, 38) + at(px, py, s * 1.1, T.castle(x)),
  },
  surf: {
    n: "a surfboard",
    k: "g",
    on: ["sand"],
    s: "u",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 18) + at(px, py, s * 1.1, T.surf(x)),
  },
  crab: {
    n: "a crab",
    k: "g",
    on: ["sand"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 24) + at(px, py, s * 1.1, T.crab(x)),
  },
  turtle: {
    n: "a sea turtle",
    k: "g",
    on: ["sand"],
    s: "u",
    t: "den",
    d: (x, px, py, s) => shade(x, px, py + 6, 60) + at(px, py, s * 1.05, T.turtle(x)),
  },
  sail: {
    n: "a sailboat",
    k: "w",
    on: ["sea", "fresh"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) => at(px, py, s * 1.2, T.boat(x), "bob"),
  },
  whale: {
    n: "a whale",
    k: "w",
    on: ["sea"],
    s: "pw",
    t: "dyen",
    d: (x, px, py, s) => at(px + 10, py + 16, s * 1.2, T.whale(x), "bob"),
  },
  rowboat: {
    n: "a rowboat at the dock",
    k: "w",
    on: ["lake"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) =>
      L("M400 640H270M396 650V676M330 650V672M276 648V668", x.c.trunk, 6) +
      R(262, 630, 140, 10, 3, x.c.brown) +
      L(`M${px + 50} ${py - 2}Q${px + 66} ${py + 8} 276 634`, x.c.trunk, 1.8) +
      at(
        px,
        py,
        1.05,
        P("M-46-8C-30 2 30 2 46-8C42 8 30 12 0 12C-30 12-42 8-46-8Z", x.c.coral) +
          L("M-24-4H20", x.c.brown, 4),
        "bob",
      ),
  },
  angler: {
    n: "someone fishing",
    k: "w",
    on: ["fresh"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) =>
      L("M360 644V674M292 644V668", x.c.trunk, 6) +
      R(274, 632, 130, 10, 3, x.c.brown) +
      at(287, 647, 1, `<g transform="scale(-1 1)">${man(x, { sit: 1, arms: [[14, -28]] })}</g>`) +
      L(`M275 619L221 585`, x.c.trunk, 2.4) +
      L(`M221 585Q215 620 211 646`, x.c.ink, 1, 0.7) +
      E(211, 648, 10, 2, x.c.white, 0.7) +
      O(211, 646, 2.8, x.c.coral),
  },
  ducks: {
    n: "ducks",
    k: "w",
    on: ["fresh"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) =>
      at(px - 50, py, 1.05, T.duck(x) + E(0, 4, 40, 3, x.c.white, 0.5), "bob") +
      (x.season === "spring"
        ? row(x, T.duck(x, x.c.gold), [
            [px + 8, py + 3, 0.5],
            [px + 42, py + 1, 0.5],
            [px + 74, py + 4, 0.5],
          ])
        : at(
            px + 34,
            py - 12,
            0.8,
            T.duck(x, x.k("#A98F7C")) + E(0, 4, 40, 3, x.c.white, 0.5),
            "bob2",
          )),
  },
  heron: {
    n: "a heron",
    k: "w",
    on: ["fresh"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) =>
      at(px + 44, py + 8, 1, T.heron(x)) + E(px + 46, py + 9, 20, 2.4, x.c.white, 0.6),
  },
  lilies: {
    n: "water lilies",
    k: "w",
    on: ["fresh"],
    s: "u",
    t: "dyen",
    d: (x, px, py, s) =>
      at(px - 60, py + 2, 0.75, T.lily(x)) +
      at(px + 64, py + 8, 0.95, T.lily(x)) +
      E(px, py - 14, 24, 4, x.c.pine, 0.8),
  },
  frog: {
    n: "a frog",
    k: "w",
    on: ["pond"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) =>
      at(px, py, 1.25, T.frog(x)) +
      E(px + 90, py + 8, 28, 5, x.c.pine) +
      E(px - 92, py - 6, 24, 4, x.c.pine),
  },
  rabbit: {
    n: "a rabbit",
    k: "g",
    on: ["grass"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px + 6, py, 28) + at(px, py, s * 1.15, T.rabbit(x, x.k("#CFAE92"))),
  },
  hare: {
    n: "a snowshoe hare",
    k: "g",
    on: ["grass"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px + 6, py, 28) + at(px, py, s * 1.15, T.rabbit(x, x.k("#FFFFFF"))),
  },
  fox: {
    n: "a fox",
    k: "g",
    on: ["grass"],
    s: "pufw",
    t: "den",
    d: (x, px, py, s) => shade(x, px + 10, py, 30) + at(px, py, s * 1.15, T.fox(x)),
  },
  doe: {
    n: "a fawn",
    k: "g",
    on: ["grass", "woods"],
    s: "pu",
    t: "den",
    d: (x, px, py, s) => shade(x, px + 4, py, 26) + at(px, py - 26, s * 1.1, T.doe(x)),
  },
  stag: {
    n: "a deer",
    k: "g",
    on: ["grass", "woods"],
    s: "fw",
    t: "den",
    d: (x, px, py, s) => shade(x, px + 4, py, 30) + at(px, py - 26, s * 1.1, T.deer(x)),
  },
  lambs: {
    n: "lambs",
    k: "g",
    on: ["grass"],
    s: "p",
    t: "dye",
    d: (x, px, py, s) =>
      [
        [-60, -4, 1.1],
        [0, 0, 0.75],
        [46, -2, 0.75],
      ]
        .map(
          (q) =>
            shade(x, px + q[0], py + q[1], 18) + at(px + q[0], py + q[1], q[2] * 1.2, T.lamb(x)),
        )
        .join(""),
  },
  sheep: {
    n: "sheep",
    k: "g",
    on: ["grass"],
    s: "pufw",
    t: "dyen",
    d: (x, px, py, s) =>
      [
        [-56, -8, 1],
        [34, 0, 1.2],
      ]
        .map(
          (q) =>
            shade(x, px + q[0], py + q[1], 24) + at(px + q[0], py + q[1], q[2] * 1.2, T.lamb(x)),
        )
        .join(""),
  },
  owl: {
    n: "an owl",
    k: "g",
    on: ["grass", "woods"],
    s: "pufw",
    t: "en",
    d: (x, px, py) =>
      R(372, 360, 40, 330, 8, x.c.trunk) +
      L("M384 520C330 508 300 512 258 516M330 511L306 488", x.c.trunk, 8) +
      (x.ice ? L("M376 514C330 503 300 507 262 511", x.c.snow, 3) : "") +
      at(294, 512, 0.85, T.owl(x).replace(/<path d="M-70 4[^>]*>/, "")),
  },
  snail: {
    n: "a snail",
    k: "g",
    on: ["grass"],
    s: "puf",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 44) + at(px, py, s * 1.15, T.snail(x)),
  },
  butterflies: {
    n: "butterflies",
    k: "a",
    on: ["grass", "rows"],
    s: "pu",
    t: "dye",
    d: (x, px, py, s) =>
      [
        [120, 560, 1.1, x.c.gold],
        [220, 520, 0.9, x.c.coral],
        [280, 586, 1, x.c.lilac],
        [176, 610, 0.7, x.c.white],
      ]
        .map((q, i) => at(q[0], q[1], q[2], T.butterfly(x, q[3]), i % 2 ? "bob" : "bob2"))
        .join(""),
  },
  fireflies: {
    n: "fireflies",
    k: "a",
    on: ["grass", "woods", "fresh", "rows"],
    s: "u",
    t: "n",
    d: (x) => {
      const r = rand(x.seed + 3);
      return Array.from({ length: 22 }, (_, i) => {
        const a = r() * 380,
          b = 480 + r() * 190;
        return (
          `<g class="${i % 2 ? "glow0" : "bob"}">` +
          O(a, b, 7, "#F9E27A", 0.25) +
          O(a, b, 2.4, "#FFF0A0") +
          "</g>"
        );
      }).join("");
    },
  },
  geese: {
    n: "geese flying over",
    k: "a",
    on: "*",
    s: "pf",
    t: "dye",
    d: (x) =>
      `<g class="drift">` +
      [
        [0, 0],
        [-22, 12],
        [22, 12],
        [-44, 24],
        [44, 24],
        [-66, 36],
        [66, 36],
      ]
        .map((q) => gull(x, 176 + q[0] * (1 - q[1] * 0.002), 372 + q[1] + q[0] * 0.22, 0.85))
        .join("") +
      "</g>",
  },
  birds: {
    n: "birds",
    k: "a",
    on: "*",
    s: "pufw",
    t: "dye",
    d: (x) => `<g class="drift2">${flock(x, 120, 400, 4)}</g>`,
  },
  balloons: {
    n: "hot air balloons",
    k: "a",
    on: ["grass", "rows", "desert", "sky", "lake"],
    s: "puf",
    t: "dye",
    d: (x) =>
      at(124, 430, 1.15, T.balloon(x, x.c.coral, x.c.gold), "bob") +
      at(250, 382, 0.7, T.balloon(x, x.c.teal, x.c.cream), "bob2") +
      at(318, 440, 0.45, T.balloon(x, x.c.plum, x.c.rose), "bob"),
  },
  plane: {
    n: "a plane",
    k: "a",
    on: ["sky", "desert", "sand", "sea"],
    s: "pufw",
    t: "dyen",
    d: (x, px, py) => at(px, py, 1, `<g transform="rotate(-4)">${T.plane2(x)}</g>`, "bob"),
  },
  birdhouse: {
    n: "a birdhouse",
    k: "g",
    on: ["grass"],
    s: "pu",
    t: "dye",
    d: (x, px, py, s) =>
      shade(x, px, py, 12) +
      L(`M${px} ${py}V${py - 110}`, x.c.trunk, 6) +
      R(px - 20, py - 150, 40, 42, 3, x.c.teal) +
      P(`M${px - 28} ${py - 148}L${px} ${py - 178}L${px + 28} ${py - 148}Z`, x.c.coral) +
      O(px, py - 130, 8, x.c.ink) +
      R(px - 12, py - 114, 24, 4, 2, x.c.trunk) +
      at(
        px + 8,
        py - 116,
        0.8,
        E(0, -8, 11, 8, x.c.slateD) +
          O(9, -15, 6, x.c.slateD) +
          P("M14-16L21-14L14-12Z", x.c.gold) +
          P("M-8-10L-20-14L-9-4Z", x.c.slateD) +
          E(2, -6, 6, 5, x.c.peach),
      ),
  },
  feeder: {
    n: "a cardinal",
    k: "g",
    on: ["grass"],
    s: "w",
    t: "dye",
    d: (x, px, py, s) =>
      L(
        `M${px + 90} ${py - 118}C${px + 40} ${py - 126} ${px} ${py - 112} ${px - 70} ${py - 124}M${px - 10} ${py - 117}L${px - 34} ${py - 142}`,
        x.c.trunk,
        7,
      ) +
      R(px + 84, py - 250, 22, 252, 6, x.c.trunk) +
      L(
        `M${px + 80} ${py - 123}C${px + 40} ${py - 131} ${px} ${py - 117} ${px - 66} ${py - 129}`,
        x.c.snow,
        4,
      ) +
      at(
        px + 6,
        py - 122,
        1.2,
        E(0, -14, 18, 13, x.k("#D5483F")) +
          O(13, -28, 10, x.k("#D5483F")) +
          P("M8-34L12-48L21-32Z", x.k("#D5483F")) +
          P("M20-30L31-26L20-23Z", x.c.gold) +
          E(19, -27, 5, 4.4, x.c.ink) +
          O(16, -31, 1.7, "#111") +
          P("M-12-14L-40-4L-12-6Z", x.k("#B93A36")),
      ),
  },
  tulips: {
    n: "tulips",
    k: "g",
    on: ["grass"],
    s: "p",
    t: "dyen",
    d: (x, px, py, s) =>
      at(px - 20, py, s * 1.3, T.tulips(x)) +
      shade(x, px + 64, py, 18) +
      at(px + 66, py, s * 1.05, T.can(x)),
  },
  sunflowers: {
    n: "sunflowers",
    k: "g",
    on: ["grass"],
    s: "u",
    t: "dyen",
    d: (x, px, py, s) => at(px, py + 4, s * 1.2, T.sunflowers(x)),
  },
  sapling: {
    n: "a young tree",
    k: "g",
    on: ["grass"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.2, T.sprout(x, 0.5)),
  },
  walker: {
    n: "someone out walking",
    k: "g",
    on: ["grass"],
    s: "pf",
    t: "dye",
    rain: 1,
    d: (x, px, py, s) =>
      E(px + 4, py + 3, 40, 5, x.c.seaL, 0.8) +
      at(
        px,
        py,
        1.35,
        L("M8-30L10-96", x.c.ink, 2.4) +
          man(x, { coat: x.c.gold, arms: [[9, -34]] }) +
          P(
            "M-36-78C-32-116 50-116 56-78C46-84 38-84 25-78C16-84 4-84-6-78C-16-84-28-84-36-78Z",
            x.c.coral,
          ),
      ),
  },
  bunting: {
    n: "bunting",
    k: "g",
    on: ["grass"],
    s: "puf",
    t: "dye",
    d: (x, px, py) => held(x, bunt2(x)) + shade(x, px, py, 40) + at(px, py, 1, T.picnic(x)),
  },
  lights: {
    n: "string lights",
    k: "g",
    on: ["grass"],
    s: "pufw",
    t: "en",
    d: (x, px, py) =>
      held(x, light2(x)) +
      (x.ice ? shade(x, px, py, 24) + at(px, py, 1, T.snowman(x)) : at(px, py, 1, T.bench(x))),
  },
  fireworks: {
    n: "fireworks",
    k: "a",
    on: ["grass", "sea", "lake", "town"],
    s: "uw",
    t: "n",
    d: (x) =>
      L("M110 420Q112 500 118 560M262 450Q262 510 258 560", x.c.gold, 1.4, 0.35) +
      burst(110, 400, 58, "#F6C667") +
      burst(262, 430, 48, "#F09C86") +
      burst(194, 350, 36, "#8FCFC2"),
  },
  gifts: {
    n: "gifts on a sled",
    k: "g",
    on: ["grass"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) =>
      shade(x, px, py, 44) +
      L(`M${px - 50} ${py}H${px + 44}Q${px + 58} ${py} ${px + 58} ${py - 14}`, x.c.trunk, 4) +
      R(px - 46, py - 16, 88, 7, 3, x.c.coral) +
      L(`M${px - 30} ${py - 10}V${py}M${px + 26} ${py - 10}V${py}`, x.c.trunk, 3.4) +
      at(px - 18, py - 16, 0.95, T.gift(x)) +
      at(px + 22, py - 16, 0.75, T.gift(x, x.c.plum, x.c.gold)),
  },
  pinelights: {
    n: "a lit pine",
    k: "g",
    on: ["grass", "woods"],
    s: "w",
    t: "dyen",
    d: (x, px, py) =>
      shade(x, px, py, 40) +
      at(
        px,
        py,
        2.3,
        T.pine(x, x.c.pineD) +
          [
            [-6, -60],
            [7, -52],
            [-10, -40],
            [4, -38],
            [14, -30],
            [-18, -20],
            [0, -18],
            [18, -14],
          ]
            .map(
              (q, i) =>
                O(q[0], q[1], 4.6, ["#F6C667", "#F09C86", "#8FCFC2"][i % 3], 0.28) +
                O(q[0], q[1], 2, ["#F6C667", "#F09C86", "#8FCFC2"][i % 3]),
            )
            .join("") +
          P("M0-84L2.6-77L9-76L4-72L6-66L0-70L-6-66L-4-72L-9-76L-2.6-77Z", x.c.gold),
      ),
  },
  hikers: {
    n: "hikers",
    k: "g",
    on: ["grass", "desert", "woods"],
    s: "puf",
    t: "dye",
    d: (x, px, py, s) =>
      [
        [-20, 0, 1.1, x.c.teal],
        [22, -3, 1, x.c.coral],
      ]
        .map(
          (q) =>
            shade(x, px + q[0], py + q[1], 13) +
            at(
              px + q[0],
              py + q[1],
              q[2],
              R(-15, -42, 12, 22, 5, x.c.trunk) +
                man(x, { coat: q[3], arms: [[13, -24]] }) +
                L("M13-30L17 0", x.c.trunk, 2.4),
            ),
        )
        .join(""),
  },
};
// ---- which of those suit which kind of day
const DECK = {
  vacation: {
    t: [
      "beach",
      "palms",
      "harbor",
      "dunes",
      "lake",
      "desert",
      "woods",
      "slopes",
      "cabin",
      "clouds",
    ],
    j: [
      "parasol",
      "castle",
      "surf",
      "crab",
      "turtle",
      "sail",
      "whale",
      "tent",
      "van",
      "hikers",
      "skier",
      "sled",
      "kite",
      "plane",
      "balloons",
      "birds",
      "fireflies",
      "rowboat",
      "dogwalk",
      "skater",
      "snowman",
      "pinelights",
    ],
  },
  off: {
    t: ["hills", "meadow", "pond", "garden", "river", "orchard", "lake"],
    j: [
      "kite",
      "bike",
      "hammock",
      "swing",
      "picnic",
      "catnap",
      "dogwalk",
      "reader",
      "cart",
      "leaves",
      "snowman",
      "skater",
      "ducks",
      "angler",
      "butterflies",
      "fireflies",
      "feeder",
      "pumpkins",
      "frog",
      "lilies",
      "owl",
    ],
    w: 1,
  },
  holiday: {
    t: ["village", "garden", "hills", "meadow", "cabin", "lake", "harbor"],
    j: [
      "bunting",
      "lights",
      "fireworks",
      "balloons",
      "picnic",
      "gifts",
      "snowman",
      "pinelights",
      "pumpkins",
      "skater",
      "kite",
      "cart",
      "swing",
    ],
    w: 1,
  },
  pto: {
    t: ["farm", "meadow", "hills", "river", "fields", "clouds", "orchard", "lake"],
    j: [
      "balloons",
      "sheep",
      "lambs",
      "rabbit",
      "bike",
      "kite",
      "swing",
      "sunflowers",
      "tulips",
      "butterflies",
      "plane",
      "pumpkins",
      "hare",
      "sail",
      "fireflies",
      "geese",
      "picnic",
      "none",
      "hammock",
      "skater",
      "snowman",
    ],
    w: 1,
  },
  sick: {
    t: ["pond", "cabin", "garden", "hills", "woods", "lake"],
    j: [
      "none",
      "lilies",
      "frog",
      "owl",
      "sheep",
      "snail",
      "feeder",
      "fawn",
      "doe",
      "hare",
      "butterflies",
      "fireflies",
      "tulips",
      "birdhouse",
      "heron",
      "ducks",
    ],
    w: 2,
    gentle: 1,
  },
  leave: {
    t: ["lake", "woods", "river", "hills", "dunes", "harbor", "meadow"],
    j: [
      "stag",
      "doe",
      "fox",
      "geese",
      "heron",
      "rowboat",
      "owl",
      "sapling",
      "birds",
      "none",
      "hare",
      "fireflies",
      "rabbit",
      "sail",
    ],
    w: 1,
  },
  bereave: {
    t: ["lake", "hills", "river", "dunes", "pond", "meadow", "harbor"],
    j: ["none", "heron", "birds", "geese", "lilies"],
    w: 1,
    quiet: 1,
  },
  other: {
    t: ["hills", "meadow", "orchard", "river", "village", "garden", "pond", "farm", "woods"],
    j: [
      "rabbit",
      "squirrel",
      "snail",
      "ducks",
      "butterflies",
      "birdhouse",
      "sheep",
      "dogwalk",
      "mushrooms",
      "walker",
      "fox",
      "hare",
      "feeder",
      "sunflowers",
      "tulips",
      "bike",
      "reader",
      "catnap",
      "geese",
      "fireflies",
      "owl",
      "snowman",
      "frog",
    ],
    w: 1,
  },
};
const SK = { spring: "p", summer: "u", fall: "f", winter: "w" },
  TK = { dawn: "d", day: "y", evening: "e", night: "n" };
const SEASILL = {
  vacation: ["hat", "case_", "radio", "book"],
  off: ["mug", "radio", "book", "catSit", "cat"],
  holiday: ["gift", "candle", "mug", "cat"],
  pto: ["book", "mug", "radio", "pot", "cat"],
  sick: ["mug", "book", "cat", "pot", "candle"],
  leave: ["book", "pot", "mug", "catSit"],
  bereave: ["candle", "pot"],
  other: ["mug", "pot", "book", "radio", "catSit"],
};
const BLOOM = { spring: "tulipVase", summer: "sunVase", fall: "gourd", winter: "pineVase" };
const BLOOMN = {
    tulipVase: "tulips",
    sunVase: "a sunflower",
    gourd: "pumpkins",
    pineVase: "pine sprigs",
  },
  SILLN = {
    hat: "a sun hat",
    case_: "a suitcase",
    radio: "a radio",
    book: "books",
    mug: "a warm mug",
    catSit: "a cat",
    cat: "a sleeping cat",
    gift: "a gift",
    candle: "a candle",
    pot: "a plant",
  };
const VASE = (x) =>
  P("M-8-40H8C8-30 18-26 18-13C18-4 12 0 0 0C-12 0-18-4-18-13C-18-26-8-30-8-40Z", x.c.slateL);
Object.assign(T, {
  tulipVase: (x) =>
    at(
      0,
      -30,
      0.9,
      T.tulips(x).replace(
        /translate\((-?)(\d+)/g,
        (m, a, b) => `translate(${a}${Math.round(b * 0.45)}`,
      ),
    ) + VASE(x),
  sunVase: (x) =>
    at(
      0,
      -22,
      1,
      L("M0 0C2-24-2-44 0-50", x.c.pineD, 4) +
        E(10, -30, 10, 5, x.c.leafD) +
        Array.from(
          { length: 10 },
          (_, i) =>
            `<g transform="translate(0 -56) rotate(${i * 36})">` +
            E(0, -16, 5, 10, x.c.gold) +
            "</g>",
        ).join("") +
        O(0, -56, 11, x.c.trunk),
    ) + VASE(x),
  gourd: (x) => at(-12, 0, 1.1, T.pumpkin(x)) + at(24, 0, 0.7, T.pumpkin(x)),
  pineVase: (x) =>
    L("M0-36L-18-84M0-36L2-94M0-36L22-80", x.c.pineD, 3) +
    [
      [-18, -84, -20],
      [2, -94, 2],
      [22, -80, 24],
    ]
      .map(
        (q) =>
          `<g transform="translate(${q[0]} ${q[1]}) rotate(${q[2]})">` +
          L("M0 0V34M0 4L-9 10M0 4L9 10M0 13L-10 20M0 13L10 20M0 22L-9 29M0 22L9 29", x.c.pine, 3) +
          "</g>",
      )
      .join("") +
    O(-8, -52, 4, x.c.berry) +
    O(8, -56, 4, x.c.berry) +
    VASE(x),
});
// Everything that can be dealt for a kind of day, at this time of year and hour.
let deals = function (type, season, time) {
  const d = DECK[type],
    out = [],
    sk = SK[season],
    tk = TK[time];
  for (const t of d.t) {
    const q = TERR[t];
    if (!q || !q.s.includes(sk)) continue;
    for (const j of d.j) {
      const u = SUBJ[j];
      if (!u || !u.s.includes(sk) || !u.t.includes(tk)) continue;
      if (u.k !== "-" && !q[u.k]) continue;
      if (u.on !== "*" && !u.on.some((h) => q.h.includes(h))) continue;
      out.push({ t, j });
    }
    if (!out.some((o) => o.t === t)) out.push({ t, j: "none" });
  }
  const things = SEASILL[type],
    win = [];
  if (d.w)
    things.forEach((a, i) => {
      if (season === "winter" && a === "hat") return;
      win.push({ win: i, a });
    });
  return { land: out, win };
};
// Shuffled so neighbours never share a place or a thing; a window turns up now and then.
let hand = function (type, season, time) {
  const { land, win } = deals(type, season, time),
    r = rand(type.length * 31 + season.length * 7 + type.charCodeAt(0) + time.length * 3);
  const pool = land
      .map((o) => [r(), o])
      .sort((a, b) => a[0] - b[0])
      .map((o) => o[1]),
    out = [];
  while (pool.length) {
    const last = out.slice(-3);
    let i = pool.findIndex(
      (o) => !last.some((l) => l.t === o.t || (l.j === o.j && o.j !== "none")),
    );
    if (i < 0) i = pool.findIndex((o) => !last.slice(-1).some((l) => l.t === o.t));
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
  }
  const every = DECK[type].w === 2 ? 2 : 4;
  win.forEach((w, i) => out.splice(Math.min(out.length, 2 + i * (every + 1)), 0, w));
  return out;
};
const weatherFor = (type, season, u, v, seed) => {
  if (u && u.rain) return "rain";
  const r = rand(seed + 101)();
  if (u && u.dry) return r < 0.55 ? "clear" : "clouds";
  if (DECK[type].quiet) return r < 0.5 ? "clear" : "clouds";
  if (season === "winter") return r < 0.4 ? "snow" : r < 0.7 ? "clouds" : "clear";
  if (DECK[type].gentle) return r < 0.4 ? "rain" : r < 0.75 ? "mist" : "clouds";
  if (type === "other" && (season === "spring" || season === "fall"))
    return r < 0.25 ? "rain" : r < 0.6 ? "clouds" : "clear";
  return r < 0.55 ? "clear" : "clouds";
};
const WVIEW = (x, v) =>
  [
    () =>
      P(ridge(x.r, 556, 12, 3), x.c.leafL) +
      at(206, 574, 1.1, T.tree(x, v)) +
      P(ridge(x.r, 590, 6, 3), x.c.leaf),
    () =>
      P("M50 600L150 440L210 540L262 470L340 600Z", x.c.slateL) +
      P(ridge(x.r, 588, 6, 3), x.c.leaf) +
      at(196, 592, 0.8, T.pine(x)),
    () =>
      town(x, 562, [x.c.peach, x.c.slateL, x.c.rose]) +
      (x.ice ? P(ridge(x.r, 596, 4, 3), x.c.leaf) : ""),
    () => P(wave(556, 2, 4, 0), x.waterL) + P(ridge(x.r, 596, 6, 3), x.c.leaf),
  ][v % 4]();
let N = 0;
let picture = function (type, season, time, v) {
  const list = hand(type, season, time),
    i = v % list.length,
    o = list[i],
    seed =
      i * 13 + type.charCodeAt(0) + season.charCodeAt(0) * 3 + Math.floor(v / list.length) * 101,
    id = "p" + ++N;
  if (o.win != null) {
    const wet = weatherFor(type, season, null, v, seed);
    const x = world(season, time, seed, wet, false);
    const bloom = BLOOM[season];
    return {
      svg: roomScene(x, type, o.win + i, id, [o.a, bloom]),
      name: "At the window, with " + (SILLN[o.a] || "") + " and " + BLOOMN[bloom],
      of: list.length,
    };
  }
  const q = TERR[o.t],
    u = SUBJ[o.j],
    flipped = seed % 2 === 1 && o.t !== "fields",
    wet = weatherFor(type, season, u, v, seed),
    x = world(season, time, seed, wet, flipped);
  let s = heavens(x, id);
  const put = u.k === "-" ? null : q[u.k],
    dr = put ? u.d(x, ...put) : "";
  let land = q.draw(x, u.k === "w" ? dr : "", u.k === "g" ? dr : "", u.k === "a" ? dr : "");
  if (o.j === "butterflies" || o.j === "fireflies") land = q.draw(x, "", "", "") + dr;
  s += flipped ? flip(land) : land;
  if (wet === "mist") s += mistBand(x, 540, 0.5) + mistBand(x, 610, 0.45);
  if (wet === "rain") s += rain(x, 30);
  if (wet === "snow") s += snowfall(x);
  if (
    season === "fall" &&
    wet !== "rain" &&
    ["orchard", "garden", "pond", "village", "hills"].includes(o.t) &&
    o.j !== "leaves"
  )
    s += leavesFalling(x);
  const nm = [q.n, u.n].filter(Boolean).join(", with ");
  return { svg: s, name: nm[0].toUpperCase() + nm.slice(1), of: list.length };
};
function roomScene(x, type, v, uid, things) {
  const wall = x.night
      ? mix(WALL[type], "#2A2F5C", 0.82)
      : x.time === "evening"
        ? mix(WALL[type], "#B98FA8", 0.22)
        : WALL[type],
    dark = x.night ? "#0E1738" : mix(WALL[type], "#8E9BB8", 0.35),
    fr = x.night ? "#7C86B4" : "#FFFFFF";
  const m = v % 4,
    round = m === 1,
    arch = m === 3,
    wide = m === 2,
    wx = wide ? 40 : 70,
    ww = wide ? 310 : 250,
    wy = 338;
  const shape = round
    ? '<circle cx="195" cy="488" r="134"/>'
    : arch
      ? `<path d="M${wx} 620V470A125 130 0 0 1 ${wx + ww} 470V620Z"/>`
      : `<rect x="${wx}" y="${wy}" width="${ww}" height="${620 - wy}" rx="14"/>`;
  const o = x.night ? { ...world(x.season, "day", x.seed, "clear", false), cloud: "#DCE3F4" } : x;
  if (x.night) for (const k in o.c) o.c[k] = mix(o.c[k], "#4A4468", 0.22);
  const col = o.c,
    draw = (n) =>
      n === "mug"
        ? T.mug(o, [col.coral, col.teal, col.gold, col.plum][v % 4])
        : n === "gift"
          ? T.gift(o, [col.teal, col.coral, col.plum, col.gold][v % 4])
          : n === "cat" || n === "catSit"
            ? T[n](o, ["#E8B487", "#A9A4B5", "#8C95BC", "#F3E6DC"][v % 4])
            : T[n]
              ? T[n](o)
              : "";
  const wetSky = x.wet === "rain" || x.wet === "snow";
  let sky = heavens(
    { ...x, wide: false, sunPos: [258, x.sunPos[1] > 440 ? 468 : 404, 24] },
    "q" + uid,
  );
  return (
    `<clipPath id="w${uid}">${shape}</clipPath>` +
    R(x.wide ? -390 : -5, -5, x.wide ? 1170 : 400, 860, 0, wall) +
    `<g clip-path="url(#w${uid})">` +
    sky +
    WVIEW(x, v) +
    (x.wet === "rain" ? rain(x, 40) : x.wet === "snow" ? snowfall(x, 60) : "") +
    "</g>" +
    shape.replace("/>", ` fill="none" stroke="${fr}" stroke-width="12"/>`) +
    (round
      ? ""
      : R(189, arch ? 346 : wy, 10, 620 - (arch ? 346 : wy), 0, fr) + R(wx, 470, ww, 9, 0, fr)) +
    (m === 0 || m === 2
      ? P(
          `M${wx - 18} 322H${wx + 46}C${wx + 44} 420 ${wx + 18} 520 ${wx - 18} 560Z`,
          mix(wall, x.night ? "#8A90C0" : "#FFFFFF", 0.45),
        ) +
        P(
          `M${wx + ww + 18} 322H${wx + ww - 46}C${wx + ww - 44} 420 ${wx + ww - 18} 520 ${wx + ww + 18} 560Z`,
          mix(wall, x.night ? "#8A90C0" : "#FFFFFF", 0.45),
        ) +
        R(wx - 28, 316, ww + 56, 8, 4, x.c.trunk)
      : "") +
    R(18, 618, 354, 20, 6, fr) +
    R(28, 638, 334, 10, 0, dark, 0.45) +
    at(116, 618, 1.15, draw(things[v % 2])) +
    at(272, 618, 1.15, draw(things[1 - (v % 2)]))
  );
}

// ---- the sky: several skies for each hour, a sun that moves, a moon with phases
const SKIES = {
  dawn: [SKY.dawn, ["#C6D0F2", "#F1D7E4", "#FBD8C6"], ["#D2DDF1", "#F4E8DC", "#FCEBC6"]],
  evening: [SKY.evening, ["#A8B3E5", "#E2BCDA", "#F8C2AC"], ["#BCC6E8", "#F0D8CC", "#FADCA4"]],
  night: [SKY.night, ["#171D48", "#30346E", "#5B5A9C"], ["#0F223E", "#1E4166", "#3D6A92"]],
};
// A glow that fades to nothing at its rim, so it melts into the sky.
const halo = (id, cx, cy, r, col, o) =>
  `<radialGradient id="${id}"><stop offset=".3" stop-color="${col}" stop-opacity="${o}"/><stop offset=".6" stop-color="${col}" stop-opacity="${f1(o * 40) / 100}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>` +
  `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="url(#${id})"/>`;
// An overcast deck: broad soft masses, no scalloped edge.
const deckOf = (x, id, y, col, o) => {
  const r = rand(x.seed + 61);
  let s = "";
  for (let i = 0; i < 4; i++)
    s +=
      `<radialGradient id="${id}${i}"><stop offset="0" stop-color="${col}" stop-opacity="${o}"/><stop offset=".55" stop-color="${col}" stop-opacity="${f1(o * 60) / 100}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>` +
      E(-40 + i * 140 + r() * 40, y + r() * 30, 150 + r() * 40, 54 + r() * 14, `url(#${id}${i})`);
  return s;
};
// The moon in its phase for the day; near new there is none, and its glow
// grows with how much of it is lit.
const moonAt = (x, mx, my) => {
  if (!moonShows(x.moonAge)) return "";
  const lit = moonLit(x.moonAge),
    sky = x.sk[1];
  return (
    halo("m" + (x.hid || x.seed), mx, my, 66, x.sun, f1(22 * (0.4 + 0.6 * lit)) / 100) +
    at(mx, my, 1, P(moonPath(x.moonAge, 23), x.sun)) +
    (lit > 0.9
      ? O(mx - 8, my - 6, 4, sky, 0.14) +
        O(mx + 7, my + 5, 5.5, sky, 0.12) +
        O(mx + 4, my - 11, 2.6, sky, 0.12)
      : "")
  );
};
// The cloud deck across a wet sky, low then high, by the hour.
const WET_DECK = {
  dawn: ["#BCC3D6", "#CFD3E0"],
  day: ["#B4C0D3", "#C8D2E0"],
  evening: ["#BFB2CB", "#D2C4D3"],
  night: ["#4C5C90", "#5D6EA4"],
};
heavens = function (x, id) {
  const wetSky = x.wet === "rain" || x.wet === "snow",
    r = rand(x.seed + 401),
    pick = Math.floor(r() * 3),
    sk = wetSky ? grey[x.time] : x.time === "day" ? DAYSKY[x.season] : SKIES[x.time][pick];
  x.sk = sk;
  x.hid = id;
  let s = `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk[0]}"/><stop offset=".45" stop-color="${sk[1]}"/><stop offset=".72" stop-color="${sk[2]}"/></linearGradient><rect${x.wide ? ' x="-390"' : ""} width="${x.wide ? 1170 : 390}" height="844" fill="url(#${id})"/>`;
  // Past the picture's edges on a wide page: only stars, with no second sun or moon.
  if (x.beyond) s = "";
  if (wetSky) {
    const [a, b] = WET_DECK[x.night ? "night" : x.time];
    if (x.beyond) return "";
    const deck =
      deckOf(x, "d" + id, 250, b, 0.7) +
      `<g class="drift">` +
      deckOf({ seed: x.seed + 9 }, "e" + id, 300, a, 0.55) +
      "</g>";
    return s + (x.wide ? `<g transform="translate(-390 0) scale(3 1)">${deck}</g>` : deck);
  }
  const [mx, my, mr] = x.sunPos;
  if (x.night) {
    const q = rand(fallSeed(x) + 77);
    // Stars keep clear of the moon's glow, which would wash them out.
    for (let i = 0; i < 30; i++) {
      const a = q() * 390,
        b = i % 3 ? 232 + q() * 280 : 14 + q() * 40;
      // On a wide page the words stand over the land's left side.
      if (x.beyond ? !x.left || b > 420 : Math.hypot(a - mx, b - my) > 70)
        s += O(a, b, q() < 0.3 ? 1.6 : 1, "#E6ECFA", f1(0.35 + q() * 0.5));
    }
    if (!x.beyond) s += moonAt(x, mx, my);
  } else if (!x.beyond) s += halo("s" + id, mx, my, mr * 2.8, x.sun, 0.36) + O(mx, my, mr, x.sun);
  if (x.wet === "clouds" && !x.beyond) {
    const n = 2 + Math.floor(r() * 3),
      clear = [...(x.keep || []), ...(x.night ? [[mx - 36, my - 36, mx + 36, my + 36]] : [])];
    for (let i = 0; i < n; i++) {
      const cx = -20 + r() * 330,
        cy = 262 + r() * 170,
        k = 0.45 + r() * 0.55;
      // A cloud spans 130 by 50 at full size, from its corner.
      const box = [cx, cy, cx + 130 * k, cy + 50 * k];
      if (clear.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]))
        continue;
      s += cloud(x, cx, cy, k, 0.85, i % 2 ? "drift2" : "drift");
    }
  }
  return s;
};
const mistOver = (x, id) =>
  `<linearGradient id="m${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${x.c.snow}" stop-opacity="0"/><stop offset=".5" stop-color="${x.c.snow}" stop-opacity=".62"/><stop offset="1" stop-color="${x.c.snow}" stop-opacity="0"/></linearGradient><g class="drift"><rect x="-30" y="500" width="450" height="130" fill="url(#m${id})"/></g>`;
// ---- new things
Object.assign(T, {
  barn: (x) =>
    R(-38, -44, 76, 44, 2, x.c.berry) +
    P("M-44-42L-30-64L0-80L30-64L44-42Z", x.ice ? x.c.slate : x.c.ink) +
    (x.ice
      ? P(
          "M-38-54L-30-66L0-82L30-66L38-54Q30-60 22-57Q10-66 0-62Q-10-66-22-57Q-30-60-38-54Z",
          x.c.white,
        )
      : "") +
    R(-13, -28, 26, 28, 1, x.c.cream) +
    L("M-13-28L13 0M13-28L-13 0", x.c.berry, 2.4) +
    R(-7, -56, 14, 11, 2, x.lit ? x.glow : x.c.cream),
  robin: (x) =>
    L("M-3-4V0M4-4V0", x.c.trunk, 2) +
    P("M-14-8L-34 0L-16-16Z", x.k("#7D6A62")) +
    E(0, -16, 16, 13, x.k("#8E7A70")) +
    O(10, -29, 9.5, x.k("#8E7A70")) +
    E(8, -15, 9.5, 11, x.k("#E2855C")) +
    E(13, -25, 5, 5, x.k("#E2855C")) +
    P("M18-30L26-27L18-25Z", x.c.gold) +
    O(13, -31, 1.7, "#1E1A22"),
  dragonfly: (x) =>
    `<g transform="rotate(-24)">` +
    [-1, 1]
      .map(
        (q) =>
          `<g transform="scale(1 ${q})">` +
          E(-4, -13, 5, 14, x.c.seaL, 0.85) +
          E(7, -12, 5, 12, x.c.seaL, 0.85) +
          "</g>",
      )
      .join("") +
    R(-30, -2, 44, 4, 2, x.c.teal) +
    O(15, 0, 4.6, x.c.teal) +
    "</g>",
  daisy: (x, c) =>
    Array.from(
      { length: 8 },
      (_, i) => `<g transform="rotate(${i * 45})">` + E(0, -8, 3.6, 6.4, c) + "</g>",
    ).join("") + O(0, 0, 5, x.c.gold),
  boots: (x, c) =>
    [-16, 12]
      .map((q) =>
        at(
          q,
          0,
          1,
          P("M-9-44H9V-14C18-12 22-8 22 0H-9Z", c) +
            R(-11, -48, 22, 8, 3, mix(c, "#FFFFFF", 0.3)) +
            R(-10, -4, 33, 5, 2, x.c.ink),
        ),
      )
      .join(""),
  pitcher: (x) =>
    L("M18-44C36-44 36-16 18-14", x.c.white, 4) +
    P("M-20-56H20L16 0H-16Z", x.c.white, 0.8) +
    P("M-18-40H18.4L16 0H-16Z", x.c.gold) +
    O(-6, -34, 6, x.c.cream) +
    O(7, -24, 6, x.c.cream) +
    [38, 60]
      .map((q) =>
        at(
          q,
          0,
          1,
          P("M-9-26H9L7 0H-7Z", x.c.white, 0.8) +
            P("M-8-18H8L7 0H-7Z", x.c.gold) +
            L("M2-18L6-34", x.c.coral, 2.4),
        ),
      )
      .join(""),
  rocker: (x) =>
    L("M-34 2Q0 12 38-2", x.c.trunk, 5) +
    L("M-22 4V-34M22 4V-34M-30-34H26M-28-34L-40-96M-28-34H-30", x.c.trunk, 5) +
    R(-32, -40, 60, 9, 4, x.c.coral) +
    `<g transform="rotate(-10 -34 -66)">` +
    R(-40, -98, 9, 62, 4, x.c.trunk) +
    R(-34, -92, 6, 50, 3, x.c.coral) +
    "</g>" +
    L("M-32-56H16M16-56V-36", x.c.trunk, 4.4),
  lampLit: (x) =>
    O(0, -24, 40, "#FFC97A", 0.26) +
    O(0, -24, 22, "#FFC97A", 0.3) +
    L("M-10-48C-10-60 10-60 10-48", x.c.ink, 2.6) +
    R(-15, -48, 30, 6, 2, x.c.ink) +
    R(-14, -42, 28, 38, 3, "#FFE2A6") +
    P("M0-34C6-26 6-16 0-12C-6-16-6-26 0-34Z", "#F6A24E") +
    L("M-14-42V-4M14-42V-4", x.c.ink, 2.6) +
    R(-17, -6, 34, 7, 2, x.c.ink),
  acorns: (x) =>
    [
      [-16, 0, 1],
      [8, 0, 1.1],
      [-2, -2, 0.8],
    ]
      .map((q) =>
        at(
          q[0],
          q[1],
          q[2],
          E(0, -8, 7, 9, x.c.brown) +
            P("M-9-12C-9-22 9-22 9-12Z", x.c.trunk) +
            L("M0-19V-23", x.c.trunk, 2.4),
        ),
      )
      .join(""),
  star: (x, c) => P("M0-20L5-6L19-6L8 3L12 17L0 9L-12 17L-8 3L-19-6L-5-6Z", c),
  armchair: (x, c) => {
    const d = mix(c, "#22305A", 0.18);
    return (
      L("M-44-6V4M44-6V4", x.c.trunk, 7) +
      R(-50, -118, 100, 104, 30, d) +
      R(-24, -84, 48, 38, 12, mix(c, "#FFFFFF", 0.45)) +
      R(-44, -52, 88, 44, 14, c) +
      R(-62, -72, 28, 68, 14, c) +
      R(34, -72, 28, 68, 14, c)
    );
  },
  teapot: (x, c) =>
    L("M22-30C44-34 42-8 22-10", c, 6) +
    P("M-22-24C-34-26-38-38-46-40L-40-46C-32-42-30-34-20-34Z", c) +
    P("M-24-4C-34-18-24-42 0-42C24-42 34-18 24-4C20 1-20 1-24-4Z", c) +
    O(0, -46, 5, mix(c, "#FFFFFF", 0.4)) +
    L("M0-58C-4-64 4-68 0-76", x.cloud, 3.4, 0.6),
  bowl: (x) =>
    O(-16, -26, 11, x.c.berry) +
    O(4, -30, 12, x.c.gold) +
    O(20, -25, 10, x.c.leafD) +
    P("M-38-24H38C36-6 22 0 0 0C-22 0-36-6-38-24Z", x.c.slateL),
});
// ---- more places, near and far
const nearGrass = (x) => {
  const r = rand(x.seed + 33);
  let s = "";
  const cols = {
    spring: [x.c.rose, x.c.white, x.c.lilac],
    summer: [x.c.coral, x.c.white, x.c.gold],
    fall: [x.c.gold, x.c.coral],
    winter: [],
  }[x.season];
  for (let i = 0; i < 30; i++) {
    let a = r() * 420 - 15;
    if (i % 3 && a > 105 && a < 285) a = a < 195 ? a - 100 : a + 100;
    const h = 40 + r() * 70,
      ln = (r() - 0.35) * 34;
    s += L(
      `M${f1(a)} 702Q${f1(a + ln * 0.2)} ${f1(702 - h * 0.6)} ${f1(a + ln)} ${f1(702 - h)}`,
      x.ice ? x.c.brown : i % 2 ? x.c.pine : x.c.leafD,
      x.ice ? 1.8 : 3.4,
    );
  }
  for (let i = 0; i < (cols.length ? 9 : 0); i++) {
    let a = 14 + i * 44 + r() * 14;
    if (a > 120 && a < 275) continue;
    const h = 70 + r() * 50;
    s +=
      L(`M${f1(a)} 702V${f1(702 - h)}`, x.c.pine, 2.6) +
      at(a, 702 - h, 1 + r() * 0.5, T.daisy(x, cols[i % cols.length]));
  }
  return s;
};
const bay = (q, y, c) =>
  P(
    `M${q} ${y}H${q + 62}V${y + 90}H${q + 56}V${y + 44}A25 25 0 0 0 ${q + 6} ${y + 44}V${y + 90}H${q}Z`,
    c,
  );
Object.assign(TERR, {
  cliffs: {
    n: "the sea cliffs",
    h: ["sea"],
    s: "pufw",
    w: [200, 626, 0.85],
    a: [220, 400, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(wave(536, 2, 5, 0), x.c.seaL) +
      glint(x, 544, 590) +
      lone(
        x,
        P("M318 566L326 508C332 500 348 500 354 508L364 566Z", x.c.slate) +
          P("M326 508C332 500 348 500 354 508L356 516H325Z", x.c.leafD),
      ) +
      P("M-10 486C30 474 80 470 118 480C128 520 120 540 136 580L150 640L-10 660Z", x.c.slateL) +
      P("M60 560L76 600L90 572L120 620L136 580L150 640H40Z", x.c.slate, 0.6) +
      P("M-10 478C30 462 80 460 122 476C122 492 110 490 96 496C70 488 30 500-10 504Z", x.c.leaf) +
      at(40, 474, 0.75, T.tree(x, 0)) +
      at(84, 470, 0.6, T.tree(x, 1)) +
      P(wave(600, 3, 4, 0), x.c.sea) +
      E(142, 622, 40, 4, x.c.white, 0.6) +
      w +
      P(wave(634, 4, 4, 1), x.c.sea) +
      P(wave(672, 5, 3, 0), x.c.seaD),
  },
  falls: {
    n: "a waterfall",
    h: ["fresh"],
    s: "pufw",
    w: [250, 668, 0.9],
    a: [200, 380, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 470, 24, 3), x.c.slateL) +
      row(x, T.pine(x), [
        [24, 478, 0.9],
        [62, 470, 1],
        [104, 466, 0.8],
        [296, 464, 0.9],
        [338, 470, 1.1],
        [376, 476, 0.9],
      ]) +
      P("M-10 474C50 462 110 460 160 464L152 640H-10Z", x.c.slate) +
      P("M236 464C290 458 350 464 400 474V640H246Z", x.c.slate) +
      P("M-10 474C50 462 110 460 160 464L158 478C110 474 50 480-10 490Z", x.c.leafD) +
      P("M236 464C290 458 350 464 400 474V490C350 478 290 474 238 478Z", x.c.leafD) +
      (x.beyond
        ? P("M150 464H246V650H146Z", x.c.slate) + P("M150 464H246V480H150Z", x.c.leafD)
        : P("M156 462H240L248 650H148Z", x.c.slateD) +
          P("M166 464C180 460 216 460 230 464L238 650H158Z", x.k(x.night ? "#C9D8F4" : "#EAF5FB")) +
          L("M180 480V600M196 470V620M213 490V610M188 620V640", x.waterL, 4, 0.9)) +
      P(wave(636, 2, 4, 0), x.water) +
      lone(
        x,
        [
          [158, 640, 26],
          [190, 644, 34],
          [224, 642, 30],
          [248, 646, 20],
        ]
          .map((q) => O(q[0], q[1], q[2] * 0.6, x.c.white, 0.8))
          .join("") + E(200, 656, 90, 8, x.c.white, 0.5),
      ) +
      w +
      P("M-10 660C60 640 80 690 160 700H400V860H-10Z", x.c.leaf) +
      (x.ice ? "" : flowers(x, 690, 700, 6, [x.c.white])),
  },
  city: {
    n: "the city park",
    h: ["grass", "town"],
    s: "pufw",
    g: [200, 674, 0.95],
    a: [200, 380, 0.9],
    draw: (x, w, g, a) => {
      const r = rand(x.seed + 7);
      let s = "";
      const lit = rand(x.seed + 97);
      const wall = (c, lo, hi, base, back) => {
        let p = -14;
        while (p < 400) {
          const q = 32 + r() * 30,
            h = lo + r() * (hi - lo),
            fill = standOut(
              c,
              back ? skyBehind(x) : [...skyBehind(x), standOut(x.c.slateL, skyBehind(x))],
            );
          s += SUP(R(p, base - h, q, h + 80, 3, fill));
          // Windows on every floor and across the width, as towers have; after dark
          // some offices are lit and the rest are dark.
          const across = Math.max(2, Math.floor((q - 6) / 12)),
            gap = (q - across * 6) / (across + 1);
          for (let y = base - h + 10; y + 8 <= base - 4; y += 17)
            for (let j = 0; j < across; j++)
              s += R(
                p + gap + j * (6 + gap),
                y,
                6,
                8,
                1,
                x.lit
                  ? lit() < (back ? 0.4 : 0.55)
                    ? x.glow
                    : mix(fill, "#141A33", 0.35)
                  : mix(fill, x.c.snow, 0.6),
                0.9,
              );
          p += q + 3;
        }
      };
      // Low enough that birds and balloons fly over the towers, never behind them.
      wall(x.c.slateL, 70, 138, 590, true);
      wall(x.c.slate, 40, 120, 594, false);
      return (
        a +
        s +
        row(x, T.tree(x, 1), [
          [10, 612, 0.9],
          [58, 608, 0.8],
          [110, 612, 0.95],
          [252, 610, 0.85],
          [304, 612, 0.95],
          [358, 610, 0.9],
        ]) +
        P(ridge(x.r, 608, 5, 3), x.c.leafL) +
        P(ridge(x.r, 640, 5, 3), x.c.leaf) +
        P(
          "M400 640C300 640 240 660 120 700C60 722 24 780 12 870H176C178 800 196 722 230 700C290 672 340 662 400 660Z",
          x.c.sand,
        ) +
        g
      );
    },
  },
  train: {
    n: "a train on a viaduct",
    h: ["grass"],
    s: "pufw",
    a: [200, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P("M-10 540L80 440L150 506L240 420L330 520L400 460V860H-10Z", x.c.slateL) +
      P(ridge(x.r, 570, 14, 3), x.c.leafL) +
      lone(x, at(168, 545, 1.25, T.train(x))) +
      [-20, 42, 104, 166, 228, 290, 352].map((q) => bay(q, 552, x.c.peach)).join("") +
      R(-10, 546, 410, 9, 0, x.c.brown) +
      P(ridge(x.r, 632, 10, 3), x.c.leaf) +
      at(50, 650, 1.2, T.tree(x, 0)) +
      at(340, 648, 1.4, T.tree(x, 1)) +
      P(ridge(x.r, 664, 5, 3), x.c.leafD),
  },
  island: {
    n: "a little island",
    h: ["sea"],
    s: "pufw",
    w: [262, 622, 0.75],
    a: [190, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(wave(530, 2, 5, 0), x.c.seaL) +
      glint(x, 538, 566) +
      lone(
        x,
        P("M64 574C100 536 150 520 200 522C260 522 300 548 322 574Z", x.c.sand) +
          P("M84 566C112 538 154 526 200 528C252 528 288 546 304 566Z", x.c.leafD) +
          at(214, 470, 0.7, T.smoke(x), "bob") +
          at(196, 538, 0.85, T.cabin(x)) +
          row(x, T.pine(x), [
            [126, 548, 0.8],
            [150, 542, 0.95],
            [252, 544, 0.9],
            [276, 552, 0.7],
          ]) +
          E(194, 576, 130, 7, x.c.slateD, 0.25),
      ) +
      P(wave(584, 3, 5, 0), x.c.sea) +
      w +
      P(wave(626, 4, 4, 1), x.c.sea) +
      P(wave(666, 5, 3, 0), x.c.seaD),
  },
  marina: {
    n: "the marina",
    h: ["sea", "dock"],
    s: "pufw",
    g: [214, 664, 0.95],
    a: [200, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 536, 10, 3), x.c.slateL) +
      P(wave(552, 2, 5, 0), x.c.seaL) +
      glint(x, 560, 590) +
      P(wave(584, 3, 5, 0), x.c.sea) +
      [
        [66, 618, 1.1, x.c.coral],
        [176, 610, 0.9, x.c.white],
        [306, 620, 1.2, x.c.teal],
      ]
        .map((q, i) =>
          at(
            q[0],
            q[1],
            q[2],
            L("M0-6V-104M0-96L26-14M0-96L-30-12", x.c.trunk, 2) +
              P("M3-16H32L3-24Z", x.c.cream) +
              P("M-38-12H38L26 8H-26Z", q[3]) +
              R(-14, -20, 24, 9, 3, x.c.cream),
            i % 2 ? "bob" : "bob2",
          ),
        )
        .join("") +
      P(wave(626, 3, 4, 1), x.c.sea) +
      [20, 130, 260, 370].map((q) => R(q, 652, 10, 80, 3, x.c.trunk)).join("") +
      R(-10, 660, 410, 13, 2, x.c.brown) +
      g,
  },
  bridge: {
    n: "a footbridge",
    h: ["bridge"],
    s: "pufw",
    g: [195, 622, 0.95],
    a: [200, 390, 0.9],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 556, 14, 3), x.c.leafL) +
      row(x, T.tree(x, 0), [
        [30, 588, 0.8],
        [78, 584, 0.7],
        [318, 586, 0.8],
        [364, 588, 0.9],
      ]) +
      P(ridge(x.r, 596, 5, 3), x.c.leaf) +
      lone(
        x,
        P(
          "M176 598C196 606 170 620 162 640C150 680 100 760 90 860H310C296 760 240 690 228 640C222 616 226 604 206 598Z",
          x.water,
        ) + L("M92 640Q195 612 298 640", x.c.brown, 11),
      ) +
      g +
      lone(
        x,
        L("M96 610Q195 582 294 610", x.c.trunk, 4.4) +
          [104, 128, 158, 195, 232, 262, 286]
            .map((q) => {
              const t = (q - 92) / 206,
                y = 640 - 56 * t * (1 - t);
              return L(`M${q} ${f1(y)}V${f1(y - 30)}`, x.c.trunk, 4);
            })
            .join(""),
      ) +
      [
        [40, 668, 1.5],
        [352, 672, 1.6],
      ]
        .map((q) => at(q[0], q[1], q[2], T.tree(x, 1)))
        .join(""),
  },
  roofs: {
    n: "the rooftops",
    h: ["roof", "town"],
    s: "pufw",
    g: [118, 610, 0.5],
    a: [220, 390, 0.9],
    draw: (x, w, g, a) => {
      const w2 = x.night || x.time === "evening" ? x.glow : x.c.seaL;
      // The hill behind the town parts from the sky, and the town from the hill.
      const hill = standOut(x.c.slateL, skyBehind(x), 1.35);
      return (
        a +
        P(ridge(x.r, 556, 14, 3), hill) +
        town(x, 606, [x.c.slateL, x.c.lilac, x.c.gray], [hill]) +
        at(292, 588, 0.9, T.smoke(x), "bob") +
        R(278, 588, 26, 70, 2, x.c.brown) +
        R(274, 584, 34, 9, 2, x.c.trunk) +
        P("M196 690L246 632H400V690Z", x.c.slateD) +
        (x.ice
          ? P(
              "M238 642L246 630H400V646Q370 640 340 648Q300 640 270 648Q254 640 238 642Z",
              x.c.white,
            )
          : "") +
        R(206, 688, 200, 180, 0, x.c.peach) +
        g +
        P("M-30 690L26 612H212L262 690Z", x.c.coral) +
        (x.ice
          ? P("M16 626L26 610H212L222 626Q196 618 170 630Q130 618 96 630Q60 618 16 626Z", x.c.white)
          : "") +
        R(-30, 688, 280, 180, 0, x.c.cream) +
        R(60, 642, 40, 38, 3, x.c.cream) +
        P("M52 646L80 622L108 646Z", x.c.berry) +
        R(69, 650, 22, 24, 2, w2) +
        R(150, 650, 30, 20, 3, w2)
      );
    },
  },
  // close up, where small things are their own size
  grass: {
    n: "the long grass",
    h: ["near", "lawn"],
    s: "pufw",
    g: [195, 674, 1.2],
    a: [190, 540, 1],
    draw: (x, w, g, a) =>
      P(ridge(x.r, 536, 16, 3), x.c.slateL) +
      P(ridge(x.r, 582, 12, 3), x.c.leafL) +
      P(ridge(x.r, 632, 6, 3), x.c.leaf) +
      g +
      nearGrass(x) +
      a,
  },
  log: {
    n: "a mossy log",
    h: ["near", "log"],
    s: "pufw",
    g: [176, 608, 1.1],
    a: [190, 420, 1],
    draw: (x, w, g, a) =>
      a +
      P(ridge(x.r, 500, 10, 3), x.c.slateL) +
      [
        [-4, 610, 2.3],
        [84, 600, 1.9],
        [196, 604, 2],
        [300, 600, 1.9],
        [386, 612, 2.4],
      ]
        .map((q) =>
          at(q[0], q[1], q[2], T.pine(x, x.ice ? x.c.pine : mix(x.c.pine, x.c.leafL, 0.45))),
        )
        .join("") +
      P(ridge(x.r, 598, 5, 3), x.c.leafL) +
      lone(
        x,
        E(195, 668, 190, 16, x.c.leafD, 0.8) +
          R(36, 608, 300, 56, 26, x.c.trunk) +
          L("M70 626H210M110 644H280M240 630H306", mix(x.c.trunk, "#FFFFFF", 0.2), 3) +
          E(330, 636, 18, 28, x.c.sandD) +
          E(330, 636, 11, 18, x.c.brown) +
          E(330, 636, 5, 8, x.c.sandD) +
          P(
            "M40 618C50 600 100 606 130 606C180 600 240 606 290 608C260 620 240 612 214 622C190 612 160 626 130 616C100 628 70 612 40 618Z",
            x.ice ? x.c.white : x.c.leafD,
          ),
      ) +
      g +
      P(ridge(x.r, 674, 4, 3), x.c.leaf) +
      [
        [20, 690],
        [368, 690],
      ]
        .map((q) =>
          [-30, -12, 8, 26]
            .map((d) =>
              L(
                `M${q[0]} ${q[1]}Q${q[0] + d * 0.4} ${q[1] - 40} ${q[0] + d * 1.4} ${q[1] - 58 + Math.abs(d) * 0.5}`,
                x.ice ? x.c.brown : x.c.pine,
                3.4,
              ),
            )
            .join(""),
        )
        .join(""),
  },
  wall: {
    n: "a garden wall",
    h: ["near", "wall"],
    s: "pufw",
    g: [190, 599, 1.15],
    a: [190, 540, 1],
    draw: (x, w, g, a) => {
      const r = rand(x.seed + 3);
      let st = "";
      for (let j = 0; j < 4; j++) {
        let p = -20 - r() * 20;
        while (p < 400) {
          const q = 36 + r() * 34;
          st += R(
            p,
            610 + j * 20,
            q,
            17,
            6,
            [x.c.gray, x.c.slateL, x.c.mist, x.c.grayD][Math.floor(r() * 4)],
          );
          p += q + 3;
        }
      }
      return (
        P(ridge(x.r, 548, 14, 3), x.c.leafL) +
        at(40, 600, 2, T.tree(x, 0)) +
        at(352, 600, 2.3, T.tree(x, 1)) +
        R(-10, 600, 410, 90, 0, x.c.grayD) +
        st +
        R(-10, 597, 410, 15, 5, x.c.slateL) +
        (x.ice ? R(-10, 593, 410, 9, 4.5, x.c.white) : "") +
        g +
        P(ridge(x.r, 680, 3, 3), x.c.leaf) +
        (x.ice
          ? ""
          : Array.from({ length: 8 }, (_, i) => {
              const q = 16 + i * 52 + r() * 14;
              return (
                L(`M${f1(q)} 692V${f1(660 + r() * 14)}`, x.c.pine, 2.6) +
                at(
                  q,
                  658 + r() * 10,
                  1.1,
                  T.daisy(
                    x,
                    x.season === "fall"
                      ? [x.c.gold, x.c.coral][i % 2]
                      : [x.c.white, x.c.rose, x.c.lilac][i % 3],
                  ),
                )
              );
            }).join("")) +
        a
      );
    },
  },
  porch: {
    n: "the porch",
    h: ["near", "porch"],
    s: "pufw",
    g: [200, 674, 1.1],
    a: [190, 540, 1],
    draw: (x, w, g, a) =>
      P(ridge(x.r, 550, 14, 3), x.c.leafL) +
      at(60, 600, 1.7, T.tree(x, 0)) +
      at(320, 602, 1.9, T.tree(x, 1)) +
      P(ridge(x.r, 596, 5, 3), x.c.leaf) +
      a +
      Array.from({ length: 17 }, (_, i) => R(-6 + i * 25, 560, 7, 84, 2, x.c.white)).join("") +
      R(-10, 552, 410, 11, 4, x.c.white) +
      R(-10, 632, 410, 9, 3, x.c.white) +
      (x.ice ? R(-10, 546, 410, 9, 4.5, x.k("#FFFFFF")) : "") +
      R(-10, 640, 410, 230, 0, x.c.sandD) +
      L("M-10 652H400M-10 668H400M-10 688H400", mix(x.c.sandD, x.c.trunk, 0.25), 1.6) +
      g,
  },
  branch: {
    n: "a branch",
    h: ["near", "perch"],
    s: "pufw",
    g: [216, 517, 1.2],
    a: [190, 560, 1],
    draw: (x, w, g, a) => {
      const lv = (q, y, c, d) =>
        `<g transform="translate(${q} ${y}) rotate(${d})">` + E(0, 0, 11, 5.5, c) + "</g>";
      return (
        P(ridge(x.r, 566, 18, 3), x.c.slateL) +
        P(ridge(x.r, 610, 12, 3), x.c.leafL) +
        P(ridge(x.r, 654, 8, 3), x.c.leaf) +
        (x.left
          ? ""
          : P("M344 870C358 760 356 640 352 560C350 480 354 420 364 360H420V870Z", x.c.trunk) +
            // The branch the owl sits on parts from the sky by its fill alone.
            P(
              "M366 556C326 520 250 530 140 508C240 512 320 504 364 520Z",
              standOut(x.c.trunk, skyBehind(x)),
            ) +
            L("M260 520C240 502 226 494 206 486M182 513C166 526 150 532 130 534", x.c.trunk, 4.4) +
            // On a wide page its whole width shows, so it narrows into its boughs.
            (x.wide && x.ice ? P("M363 380C366 352 378 330 383 272H400V380Z", x.c.trunk) : "") +
            (x.ice
              ? L(
                  "M376 372C370 330 346 310 326 280M384 366C388 330 384 300 392 262M366 400C350 380 330 370 306 364",
                  x.c.trunk,
                  9,
                ) + L("M346 518C300 506 240 514 150 507", x.c.white, 4.6)
              : [
                  [396, 330, 70],
                  [346, 352, 42],
                  [372, 404, 44],
                  [330, 312, 30],
                ]
                  .map((q, i) => O(q[0], q[1], q[2], x.c[i % 2 ? "crownB" : "crownA"]))
                  .join("") +
                [
                  [140, 506, -10],
                  [156, 498, 30],
                  [134, 532, 20],
                  [150, 534, -30],
                  [208, 484, 40],
                  [222, 492, -20],
                  [176, 522, 60],
                  [268, 506, -40],
                ]
                  .map((q, i) => lv(q[0], q[1], x.c["crown" + "ABC"[i % 3]], q[2]))
                  .join(""))) +
        g +
        a
      );
    },
  },
  lilypads: {
    n: "the lily pads",
    h: ["near", "pads"],
    s: "puf",
    w: [195, 648, 1.3],
    g: [195, 648, 1.3],
    a: [190, 540, 1],
    draw: (x, w, g, a) =>
      P(ridge(x.r, 536, 10, 3), x.c.leafL) +
      at(50, 566, 1.2, T.tree(x, 0)) +
      P(ridge(x.r, 560, 4, 3), x.c.leafD) +
      P(wave(570, 2, 4, 0), x.water) +
      glint(x, 584, 640) +
      [
        [84, 602, 32, 7],
        [306, 598, 36, 8],
        [256, 620, 24, 5],
        [48, 650, 44, 11],
        [346, 652, 48, 12],
        [196, 652, 92, 20],
      ]
        .map(
          (q) =>
            E(...q, x.c.pine) +
            P(`M${q[0]} ${q[1]}l${q[2]} ${-q[3] * 0.5}l${-q[2] * 0.1} ${q[3]}Z`, x.water),
        )
        .join("") +
      (w || g) +
      a +
      [
        [10, 18],
        [28, -6],
        [362, 6],
        [382, -14],
      ]
        .map(
          (q, i) =>
            L(`M${q[0]} 710Q${q[0] + q[1] * 0.3} 640 ${q[0] + q[1]} ${580 + i * 8}`, x.c.pineD, 4) +
            (i % 2 ? R(q[0] + q[1] - 5, 566 + i * 8, 10, 36, 5, x.c.trunk) : ""),
        )
        .join(""),
  },
  shells: {
    n: "the water's edge",
    h: ["near", "shore"],
    s: "puf",
    g: [195, 668, 1.25],
    a: [190, 400, 1],
    draw: (x, w, g, a) =>
      a +
      P(wave(520, 2, 5, 0), x.c.seaL) +
      glint(x, 528, 560) +
      P(wave(556, 3, 5, 1), x.c.sea) +
      P(wave(598, 6, 3, 0), x.c.white, 0.9) +
      P(wave(606, 6, 3, 0), x.c.cream) +
      P(wave(622, 5, 3, 0), x.c.sand) +
      at(62, 664, 0.8, T.star(x, x.c.coral)) +
      at(338, 650, 0.5, T.star(x, x.c.rose)) +
      [
        [316, 676, x.c.white],
        [104, 644, x.c.rose],
        [282, 640, x.c.peach],
      ]
        .map((q) =>
          at(
            q[0],
            q[1],
            0.8,
            P("M0 0C-16-4-18-20 0-24C18-20 16-4 0 0Z", q[2]) +
              L("M0-2V-20M-4-3L-9-18M4-3L9-18", x.c.sandD, 1.6),
          ),
        )
        .join("") +
      g,
  },
});
// The lamp's beam, brightest at the lamp and gone well before it reaches anything in the sky.
const beam = (x, lx, ly) =>
  `<linearGradient id="b${x.hid}" gradientUnits="userSpaceOnUse" x1="${lx}" y1="${ly}" x2="${lx - 96}" y2="${ly}"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".5"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></linearGradient>` +
  P(`M${lx} ${ly - 3}L${lx - 96} ${ly - 20}V${ly + 22}L${lx} ${ly + 3}Z`, `url(#b${x.hid})`);
TERR.harbor.draw = (x, w, g, a) =>
  a +
  P(ridge(x.r, 522, 7, 3), x.c.slateL) +
  P(wave(546, 3, 5, 0), x.c.seaL) +
  glint(x, 552, 600) +
  (x.lit ? lone(x, beam(x, 318, 404)) : "") +
  P("M400 512C350 510 300 530 272 570L240 660H400Z", x.c.slate) +
  P("M400 506C352 504 304 524 276 560C310 552 350 560 400 548Z", x.c.leaf) +
  lone(x, at(332, 524, 1.5, T.lighthouse(x)) + at(372, 526, 0.6, T.cabin(x))) +
  P(wave(606, 4, 4, 0), x.c.sea) +
  E(262, 620, 50, 4, x.c.white, 0.6) +
  w +
  P(wave(626, 5, 4, 1), x.c.sea) +
  P(wave(670, 6, 3, 0), x.c.seaD);
// ---- more to find there
const cats = (x) => x.k(["#E8B487", "#8E8A9C", "#F3E6DC", "#5B6488", "#C98F6B"][x.seed % 5]);
Object.assign(SUBJ, {
  catnap: {
    n: "a napping cat",
    k: "g",
    on: ["porch", "wall"],
    s: "pufw",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 44) + at(px, py, s * 1.05, T.cat(x, cats(x))),
  },
  catsits: {
    n: "a cat",
    k: "g",
    on: ["porch", "wall", "roof"],
    s: "pufw",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s, T.catSit(x, cats(x))),
  },
  robin: {
    n: "a robin",
    k: "g",
    on: ["perch", "wall", "log"],
    s: "pufw",
    t: "dye",
    d: (x, px, py, s) => at(px, py, s * 1.1, T.robin(x)),
  },
  robins: {
    n: "two birds",
    k: "g",
    on: ["perch", "wall"],
    s: "p",
    t: "dye",
    d: (x, px, py, s) =>
      at(px, py, s * 1.1, T.robin(x)) +
      at(px + 78, py + 2, s * 1.1, `<g transform="scale(-1 1)">${T.robin(x)}</g>`),
  },
  owl: {
    n: "an owl",
    k: "g",
    on: ["perch"],
    s: "pufw",
    t: "n",
    d: (x, px, py, s) =>
      at(
        px,
        py + 3,
        s * 0.95,
        T.owl(x)
          .replace(/<path d="M-70 4[^>]*>/, "")
          .replace("M-14-45Q-9-40-4-45M4-45Q9-40 14-45", "M-9-46H-9M9-46H9")
          .replace(/stroke-width="2"/, 'stroke-width="8"'),
      ),
  },
  squirrel: {
    n: "a squirrel",
    k: "g",
    on: ["perch", "log", "wall", "lawn"],
    s: "f",
    t: "dye",
    d: (x, px, py, s) => at(px, py, s * 0.9, T.squirrel(x)),
  },
  hog: {
    n: "a hedgehog",
    k: "g",
    on: ["lawn", "log"],
    s: "puf",
    t: "en",
    d: (x, px, py, s) => at(px, py, s * 1.1, T.hog(x)),
  },
  snail: {
    n: "a snail",
    k: "g",
    on: ["wall", "log", "lawn"],
    s: "puf",
    t: "dyen",
    rain: 1,
    d: (x, px, py, s) => at(px, py, s * 0.85, T.snail(x)),
  },
  mushrooms: {
    n: "mushrooms",
    k: "g",
    on: ["log", "lawn"],
    s: "f",
    t: "dyen",
    d: (x, px, py, s) => at(px, py + 4, s * 1.1, T.mushrooms(x)),
  },
  acorns: {
    n: "acorns",
    k: "g",
    on: ["log", "wall", "porch"],
    s: "f",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.2, T.acorns(x)),
  },
  rabbit: {
    n: "a rabbit",
    k: "g",
    on: ["lawn"],
    s: "pu",
    t: "den",
    d: (x, px, py, s) => at(px, py, s, T.rabbit(x, x.k("#CFAE92"))),
  },
  hare: {
    n: "a snowshoe hare",
    k: "g",
    on: ["lawn"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px + 10, py, 36) + at(px, py, s, T.rabbit(x, x.k("#FFFFFF"))),
  },
  frog: {
    n: "a frog",
    k: "w",
    on: ["pads"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.15, T.frog(x)),
  },
  lilies: {
    n: "water lilies",
    k: "w",
    on: ["pads"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) =>
      at(px, py - 2, s * 1.1, T.lily(x)) +
      at(96, 600, 0.6, T.lily(x)) +
      at(306, 596, 0.7, T.lily(x)),
  },
  dragonfly: {
    n: "a dragonfly",
    k: "a",
    on: ["pads"],
    s: "u",
    t: "dye",
    d: (x) => at(150, 560, 1.2, T.dragonfly(x), "bob") + at(262, 530, 0.9, T.dragonfly(x), "bob2"),
  },
  butterflies: {
    n: "butterflies",
    k: "a",
    on: ["lawn", "wall"],
    s: "pu",
    t: "dy",
    d: (x) =>
      [
        [112, 540, 1.2, x.c.gold],
        [220, 500, 1, x.c.coral],
        [286, 566, 1.1, x.c.plum],
        [176, 590, 0.8, x.c.white],
      ]
        .map((q, i) => at(q[0], q[1], q[2], T.butterfly(x, q[3]), i % 2 ? "bob" : "bob2"))
        .join(""),
  },
  tulips: {
    n: "tulips",
    k: "g",
    on: ["lawn", "porch"],
    s: "p",
    t: "dyen",
    // on the porch they grow in a planter box, not out of the boards
    d: (x, px, py, s) =>
      (x.deck
        ? at(px - 20, py - 14 * s, s * 1.5, T.tulips(x)) +
          R(px - 20 - 54 * s, py - 24 * s, 108 * s, 24 * s, 3, x.c.brown) +
          R(px - 20 - 58 * s, py - 28 * s, 116 * s, 7 * s, 2, mix(x.c.brown, "#3A2A2A", 0.2))
        : at(px - 20, py, s * 1.5, T.tulips(x))) + at(px + 64, py, s, T.can(x)),
  },
  crab: {
    n: "a crab",
    k: "g",
    on: ["shore"],
    s: "pu",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py, 28) + at(px, py, s, T.crab(x)),
  },
  castle: {
    n: "a sandcastle",
    k: "g",
    on: ["shore", "sand"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) => shade(x, px, py, 34 * s) + at(px, py, s * 0.95, T.castle(x)),
  },
  turtle: {
    n: "a sea turtle",
    k: "g",
    on: ["shore"],
    s: "u",
    t: "den",
    d: (x, px, py, s) => shade(x, px, py + 6, 56) + at(px, py, s * 0.85, T.turtle(x)),
  },
  pumpkins: {
    n: "pumpkins",
    k: "g",
    on: ["porch", "wall"],
    s: "f",
    t: "dyen",
    d: (x, px, py, s) => at(px, py, s * 1.15, T.pumpkins(x)),
  },
  patch: {
    n: "a pumpkin patch",
    k: "g",
    on: ["grass"],
    s: "f",
    t: "dyen",
    in: ["farm", "hills", "orchard", "meadow"],
    d: (x, px, py) =>
      [
        [-90, -8, 0.4],
        [-56, 0, 0.55],
        [-20, -10, 0.45],
        [14, 2, 0.6],
        [52, -8, 0.45],
        [88, 0, 0.5],
      ]
        .map((q) => at(px + q[0], py + q[1], q[2], T.pumpkin(x)))
        .join(""),
  },
  boots: {
    n: "rain boots",
    k: "g",
    on: ["porch"],
    s: "pf",
    t: "dyen",
    rain: 1,
    d: (x, px, py, s) => shade(x, px + 4, py, 30) + at(px, py, s * 1.1, T.boots(x, x.c.gold)),
  },
  snowboots: {
    n: "snow boots",
    k: "g",
    on: ["porch"],
    s: "w",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px + 4, py, 30) + at(px, py, s * 1.1, T.boots(x, x.c.berry)),
  },
  lemonade: {
    n: "lemonade",
    k: "g",
    on: ["porch"],
    s: "u",
    t: "dye",
    d: (x, px, py, s) =>
      R(px - 44, py - 34, 130, 8, 3, x.c.white) +
      L(`M${px - 34} ${py - 28}V${py}M${px + 76} ${py - 28}V${py}`, x.c.white, 6) +
      at(px - 4, py - 34, s * 0.95, T.pitcher(x)),
  },
  rocker: {
    n: "a rocking chair",
    k: "g",
    on: ["porch"],
    s: "pufw",
    t: "dyen",
    d: (x, px, py, s) => shade(x, px, py + 4, 42) + at(px, py, s * 1.15, T.rocker(x)),
  },
  lantern: {
    n: "a lantern",
    k: "g",
    on: ["porch", "wall"],
    s: "pufw",
    t: "en",
    d: (x, px, py, s) => at(px, py, s * 1.15, T.lampLit(x), "glow"),
  },
  feeder: {
    n: "a cardinal",
    k: "g",
    on: ["perch"],
    s: "w",
    t: "dye",
    d: (x, px, py, s) =>
      at(
        px,
        py,
        s * 1.1,
        L("M-3-4V0M4-4V0", x.c.trunk, 2) +
          P("M-12-14L-40-4L-12-6Z", x.k("#B93A36")) +
          E(0, -14, 18, 13, x.k("#D5483F")) +
          O(13, -28, 10, x.k("#D5483F")) +
          P("M8-34L12-48L21-32Z", x.k("#D5483F")) +
          P("M20-30L31-26L20-23Z", x.c.gold) +
          E(19, -27, 5, 4.4, x.c.ink) +
          O(16, -31, 1.7, "#111"),
      ),
  },
  gulls: {
    n: "gulls",
    k: "a",
    on: ["sea", "dock"],
    s: "pufw",
    t: "dye",
    d: (x) =>
      [
        [120, 392, 1.3],
        [168, 372, 1],
        [230, 404, 0.8],
        [186, 430, 0.8],
      ]
        .map((q, i) => `<g class="${i % 2 ? "bob" : "bob2"}">` + gull(x, q[0], q[1], q[2]) + "</g>")
        .join(""),
  },
  geese: {
    n: "geese flying over",
    k: "a",
    on: "*",
    s: "pf",
    t: "dye",
    d: (x) =>
      `<g class="bob">` +
      [
        [0, 0],
        [-22, 12],
        [22, 12],
        [-44, 24],
        [44, 24],
        [-66, 36],
        [66, 36],
      ]
        .map((q) => gull(x, 176 + q[0] * (1 - q[1] * 0.002), 372 + q[1] + q[0] * 0.22, 0.85))
        .join("") +
      "</g>",
  },
  birds: {
    n: "birds",
    k: "a",
    on: "*",
    s: "pufw",
    t: "dye",
    d: (x) => `<g class="bob2">${flock(x, 120, 400, 4)}</g>`,
  },
  dock: {
    n: "a dog walk",
    k: "g",
    on: ["dock", "bridge"],
    s: "pufw",
    t: "dye",
    d: (x, px, py, s) => SUBJ.dogwalk.d(x, px, py, s),
  },
  cross: {
    n: "someone out walking",
    k: "g",
    on: ["bridge"],
    s: "puf",
    t: "dye",
    rain: 1,
    d: (x, px, py) =>
      at(
        px,
        py + 2,
        1.05,
        L("M8-30L10-96", x.c.ink, 2.4) +
          man(x, { coat: x.c.gold, arms: [[9, -34]] }) +
          P(
            "M-36-78C-32-116 50-116 56-78C46-84 38-84 25-78C16-84 4-84-6-78C-16-84-28-84-36-78Z",
            x.c.coral,
          ),
      ),
  },
});
// the same size as the people beside them
const size = (j, k) => {
  const d = SUBJ[j].d;
  SUBJ[j].d = (x, px, py, s) => d(x, px, py, s * k);
};
size("cart", 0.68);
size("lambs", 1);
size("gifts", 0.85);
size("snowman", 0.85);
size("sunflowers", 0.72);
size("picnic", 0.9);
size("fox", 0.75);
for (const [j, l] of Object.entries({
  sheep: ["farm", "hills", "meadow"],
  lambs: ["farm", "hills", "meadow"],
  // lights hang where someone lives to switch them on
  pinelights: ["village", "cabin", "city"],
  lights: ["village", "garden", "meadow", "cabin"],
  bunting: ["village", "garden", "hills", "meadow", "city"],
  sunflowers: ["farm", "meadow", "garden", "orchard"],
  doe: ["meadow", "hills", "woods", "river"],
  stag: ["meadow", "hills", "woods", "river"],
  fox: ["meadow", "hills", "woods", "river"],
  tent: ["meadow", "hills", "woods", "river", "desert"],
  van: ["beach", "dunes", "meadow", "hills", "woods", "river", "desert"],
  hammock: ["meadow", "hills", "garden"],
  swing: ["meadow", "hills"],
  sapling: ["meadow", "hills", "garden", "river"],
  leaves: ["garden", "orchard", "city"],
  cart: ["city", "village", "beach"],
  // a kite needs open ground, clear of trees
  kite: [
    "beach",
    "cabin",
    "city",
    "dunes",
    "farm",
    "garden",
    "hills",
    "meadow",
    "palms",
    "river",
    "village",
  ],
  hikers: ["hills", "woods", "river", "desert", "meadow"],
  fireflies: [
    "meadow",
    "hills",
    "woods",
    "pond",
    "garden",
    "river",
    "grass",
    "wall",
    "lilypads",
    "orchard",
    "fields",
  ],
}))
  SUBJ[j].in = l;
SUBJ.lambs.d = (x, px, py) =>
  [
    [-60, -4, 0.85],
    [-8, 0, 0.55],
    [36, -2, 0.55],
  ]
    .map(
      (q) =>
        shade(x, px + q[0], py + q[1], 16 * q[2]) + at(px + q[0], py + q[1], q[2] * 1.3, T.lamb(x)),
    )
    .join("");
SUBJ.sheep.d = (x, px, py) =>
  [
    [-70, -12, 0.8],
    [-6, 0, 1],
    [54, -8, 0.85],
  ]
    .map(
      (q) => shade(x, px + q[0], py + q[1], 20) + at(px + q[0], py + q[1], q[2] * 1.1, T.lamb(x)),
    )
    .join("");
SUBJ.fireflies.on = "*";
// Not over the mountain lake, whose peaks would hide the bursts.
SUBJ.fireworks.in = [
  "meadow",
  "marina",
  "city",
  "roofs",
  "harbor",
  "hills",
  "garden",
  "village",
  "cabin",
];
delete SUBJ.birdhouse;
const held2 = (x, fn) =>
  L("M40 668V500M350 668V500", x.c.trunk, 6) +
  O(40, 498, 5, x.c.gold) +
  O(350, 498, 5, x.c.gold) +
  fn;
const curve = (n, f) =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return f(40 + 310 * t, 506 + 96 * t * (1 - t), i);
  }).join("");
SUBJ.bunting.d = (x, px, py) =>
  held2(
    x,
    L("M40 504Q195 552 350 504", x.c.ink, 1.6, 0.6) +
      curve(10, (a, b, i) =>
        at(
          a,
          b,
          0.9,
          P("M-12-1H12L0 22Z", [x.c.coral, x.c.gold, x.c.teal, x.c.plum][i % 4]),
          "sway0",
        ),
      ),
  ) +
  shade(x, px, py, 40) +
  at(px, py, 0.85, T.picnic(x));
SUBJ.lights.d = (x, px, py) =>
  held2(
    x,
    L("M40 504Q195 552 350 504", x.night ? "#8FA0D0" : x.c.ink, 1.5, 0.6) +
      curve(14, (a, b, i) => {
        const c = ["#F6C667", "#F09C86", "#8FCFC2", "#C9B4EC"][i % 4];
        return O(a, b + 4, 10, c, 0.28) + O(a, b + 4, 4.4, c);
      }),
  ) +
  (x.ice
    ? shade(x, px, py, 20) + at(px, py, 0.8, T.snowman(x))
    : shade(x, px, py, 40) + at(px, py, 1, T.bench(x)));
const add = (t, places, things) => {
  DECK[t].t.push(...places);
  DECK[t].j.push(...things);
};
add(
  "vacation",
  ["cliffs", "island", "marina", "shells", "falls", "train"],
  ["gulls", "dock", "hikers", "geese"],
);
add(
  "off",
  ["city", "bridge", "porch", "wall", "roofs", "grass", "branch", "meadow"],
  [
    "catsits",
    "robin",
    "squirrel",
    "rocker",
    "lemonade",
    "snail",
    "hog",
    "rabbit",
    "hare",
    "dock",
    "tulips",
    "snowboots",
    "lantern",
    "patch",
    "acorns",
    "robins",
    "sheep",
  ],
);
add(
  "holiday",
  ["city", "roofs", "porch", "marina"],
  [
    "lantern",
    "pumpkins",
    "patch",
    "lemonade",
    "catsits",
    "dock",
    "rocker",
    "dogwalk",
    "snowboots",
    "tulips",
    "sled",
  ],
);
add(
  "pto",
  ["train", "bridge", "grass", "porch", "cliffs", "city", "wall", "falls"],
  [
    "catnap",
    "rocker",
    "lemonade",
    "dock",
    "robin",
    "gulls",
    "hog",
    "birds",
    "patch",
    "dogwalk",
    "reader",
    "lantern",
  ],
);
add(
  "sick",
  ["branch", "lilypads", "wall", "porch", "grass"],
  [
    "robin",
    "rabbit",
    "catnap",
    "catsits",
    "dragonfly",
    "snail",
    "lantern",
    "boots",
    "snowboots",
    "hog",
    "robins",
    "rocker",
  ],
);
add(
  "leave",
  ["branch", "cliffs", "falls", "island", "train", "bridge", "porch", "grass"],
  ["robin", "robins", "hare", "gulls", "rocker", "lantern", "cross", "hog"],
);
add("bereave", ["branch", "cliffs", "porch", "island", "falls"], ["robin", "lantern", "gulls"]);
add(
  "other",
  [
    "train",
    "bridge",
    "city",
    "porch",
    "wall",
    "branch",
    "log",
    "grass",
    "lilypads",
    "roofs",
    "marina",
  ],
  [
    "catsits",
    "catnap",
    "robin",
    "acorns",
    "hog",
    "dragonfly",
    "boots",
    "snowboots",
    "lantern",
    "cross",
    "dock",
    "gulls",
    "cart",
    "rocker",
    "patch",
    "robins",
  ],
);
DECK.vacation.t.push("meadow");
// ---- indoors
const inside = (x, type) => {
  const wall = x.night
      ? mix(WALL[type], "#2A2F5C", 0.82)
      : x.time === "evening"
        ? mix(WALL[type], "#B98FA8", 0.22)
        : WALL[type],
    floor = x.night ? "#3A3558" : mix(WALL[type], "#B08A72", 0.5);
  const c = { ...C };
  if (x.night) for (const k in c) c[k] = mix(c[k], "#4A4468", 0.24);
  return {
    wall,
    floor,
    o: {
      ...x,
      c,
      night: false,
      time: x.time,
      cloud: x.night ? "#DCE3F4" : "#FFFFFF",
      k: (h) => (x.night ? mix(h, "#4A4468", 0.24) : h),
    },
    lit: x.time !== "day",
    trim: x.night ? "#7C86B4" : "#FFFFFF",
  };
};
const pane = (x, id, px, py, w, h, trim, v) =>
  `<clipPath id="w${id}"><rect x="${px}" y="${py}" width="${w}" height="${h}" rx="10"/></clipPath><g clip-path="url(#w${id})">` +
  heavens({ ...x, sunPos: [px + w * 0.7, py + h * 0.32, 16] }, "q" + id) +
  `<g transform="translate(0 ${py + h - 620})">` +
  WVIEW(x, v) +
  "</g>" +
  (x.wet === "rain" ? rain(x, 40) : x.wet === "snow" ? snowfall(x, 60) : "") +
  `</g><rect x="${px}" y="${py}" width="${w}" height="${h}" rx="10" fill="none" stroke="${trim}" stroke-width="9"/>` +
  R(px + w / 2 - 3, py, 6, h, 0, trim) +
  R(px - 12, py + h, w + 24, 10, 4, trim);
const lampGlow = (x, y, on) =>
  on ? O(x, y, 92, "#FFD08A", 0.14) + O(x, y, 56, "#FFD08A", 0.18) : "";
const ROOMS = {
  nook: {
    n: "A reading corner",
    s: "pufw",
    d: (x, q, id, v) => {
      const o = q.o,
        c = o.c,
        chair = [c.teal, c.coral, c.plum, c.gold][v % 4];
      return (
        R(22, 432, 96, 220, 6, c.brown) +
        [446, 496, 546, 596]
          .map(
            (y, j) =>
              R(30, y, 80, 42, 3, mix(c.brown, "#3A2A2A", 0.28)) +
              Array.from({ length: 6 }, (_, i) =>
                R(
                  34 + i * 12,
                  y + 8 + ((i * 7 + j * 5) % 3) * 5,
                  9,
                  34 - ((i * 7 + j * 5) % 3) * 5,
                  1.5,
                  [c.coral, c.teal, c.gold, c.plum, c.cream, c.slateD][(i + j * 2) % 6],
                ),
              ).join(""),
          )
          .join("") +
        R(168, 372, 92, 74, 4, q.trim) +
        R(176, 380, 76, 58, 2, c.seaL) +
        P("M176 438L200 404L220 424L234 408L252 438Z", c.leafD) +
        lampGlow(330, 432, q.lit) +
        L("M330 652V436", c.trunk, 5) +
        P("M308 440L318 404H342L352 440Z", q.lit ? "#FFE0A0" : c.cream) +
        E(330, 654, 22, 5, c.trunk) +
        E(216, 670, 150, 18, mix(chair, "#FFFFFF", 0.55)) +
        at(222, 652, 1.25, T.armchair(o, chair)) +
        (v % 2 ? at(216, 598, 0.72, T.cat(o, cats(o))) : at(218, 590, 0.55, T.book(o)))
      );
    },
  },
  hearth: {
    n: "By the fire",
    s: "fw",
    d: (x, q, id, v) => {
      const o = q.o,
        c = o.c;
      return (
        R(96, 470, 198, 182, 4, c.peach) +
        [0, 1, 2, 3, 4, 5, 6, 7]
          .map((j) =>
            [0, 1, 2, 3, 4]
              .map((i) =>
                R(
                  100 + i * 39 - (j % 2) * 18 + (j % 2 ? 18 : 0) * (i ? 1 : 1),
                  476 + j * 22,
                  35,
                  18,
                  3,
                  mix(c.peach, c.coral, 0.16 + ((i + j) % 3) * 0.1),
                ),
              )
              .join(""),
          )
          .join("") +
        P("M134 652V566C134 520 256 520 256 566V652Z", mix(c.ink, "#1A1626", 0.5)) +
        O(195, 620, 64, "#FFB45E", 0.3) +
        L("M160 646L230 634M160 634L230 646", c.trunk, 12) +
        at(
          195,
          638,
          2,
          P("M0-34C14-20 16-4 0 0C-16-4-12-18 0-34Z", "#F6A24E") +
            P("M0-20C8-12 8-2 0 0C-8-2-6-10 0-20Z", "#FFE08A"),
          "glow",
        ) +
        R(76, 456, 238, 18, 6, q.trim) +
        at(112, 456, 0.85, T.candle(o)) +
        at(278, 456, 0.8, x.season === "fall" ? T.pumpkin(o) : T.pineVase(o)) +
        (v % 2 ? at(196, 456, 0.72, T.book(o)) : at(196, 456, 0.75, T.mug(o, c.teal))) +
        E(195, 674, 160, 17, mix(c.berry, "#FFFFFF", 0.35)) +
        (v % 3 === 1 ? "" : at(290, 672, 0.8, T.cat(o, cats(o)))) +
        [
          [40, 644],
          [58, 644],
          [49, 628],
        ]
          .map((w) => O(w[0], w[1], 12, c.brown) + O(w[0], w[1], 6, c.sandD))
          .join("")
      );
    },
  },
  kitchen: {
    n: "The kitchen table",
    s: "pufw",
    d: (x, q, id, v) => {
      const o = q.o,
        c = o.c,
        b = BLOOM[x.season];
      return (
        pane(x, id, 104, 340, 182, 150, q.trim, v) +
        R(18, 602, 354, 16, 6, c.brown) +
        R(44, 618, 14, 230, 3, c.trunk) +
        R(332, 618, 14, 230, 3, c.trunk) +
        at(104, 602, 1.15, T.teapot(o, [c.coral, c.teal, c.plum, c.gold][v % 4])) +
        at(
          182,
          602,
          0.85,
          T.mug(o, [c.teal, c.gold, c.coral, c.cream][v % 4]).replace(/^<path[^>]*>/, ""),
        ) +
        at(246, 602, 0.95, T.bowl(o)) +
        at(322, 602, 0.9, T[b](o))
      );
    },
  },
  bed: {
    n: "A warm bed",
    s: "pufw",
    d: (x, q, id, v) => {
      const o = q.o,
        c = o.c,
        k = [c.teal, c.lilac, c.rose, c.gold][v % 4];
      return (
        pane(x, id, 118, 318, 154, 128, q.trim, v) +
        R(52, 520, 232, 130, 22, c.brown) +
        R(72, 556, 92, 52, 20, q.o.k("#FFFFFF")) +
        R(170, 556, 92, 52, 20, c.cream) +
        P(
          "M36 694V626C36 600 60 590 90 592C150 588 200 596 250 590C282 590 300 604 300 626V694Z",
          k,
        ) +
        P(
          "M36 626C36 600 60 590 90 592C150 588 200 596 250 590C282 590 300 604 300 626V634C220 620 110 622 36 634Z",
          c.cream,
        ) +
        [0, 1, 2, 3, 4]
          .map((i) => R(56 + i * 50, 650 + (i % 2) * 14, 26, 26, 5, mix(k, "#FFFFFF", 0.35)))
          .join("") +
        R(312, 604, 62, 90, 6, c.trunk) +
        R(320, 618, 46, 26, 4, mix(c.trunk, "#FFFFFF", 0.14)) +
        lampGlow(350, 548, q.lit) +
        R(346, 574, 6, 30, 2, c.cream) +
        P("M332 576L340 546H358L366 576Z", q.lit ? "#FFE0A0" : c.cream) +
        at(326, 604, 0.42, T.mug(o, c.coral)) +
        at(200, 624, 0.8, T.cat(o, cats(o)))
      );
    },
  },
};
const HOME = {
  off: ["nook", "kitchen", "hearth"],
  holiday: ["hearth", "kitchen"],
  pto: ["nook", "hearth", "kitchen"],
  sick: ["bed", "nook", "kitchen", "hearth"],
  leave: ["nook", "kitchen"],
  bereave: ["nook"],
  other: ["nook", "kitchen", "hearth"],
};
DECK.bereave.w = 1;
SEASILL.bereave = ["candle", "pot"];
// ---- dealing
deals = function (type, season, time) {
  const d = DECK[type],
    out = [],
    sk = SK[season],
    tk = TK[time],
    seen = new Set();
  for (const t of new Set(d.t)) {
    const q = TERR[t];
    if (!q || !q.s.includes(sk)) continue;
    let any = 0;
    for (const j of new Set([...d.j, ...(d.quiet || d.gentle ? [] : ["plane"])])) {
      const u = SUBJ[j];
      if (!u || !u.s.includes(sk) || !u.t.includes(tk)) continue;
      if (u.in && !u.in.includes(t)) continue;
      if (u.k !== "-" && !q[u.k]) continue;
      if (u.on !== "*" && !u.on.some((h) => q.h.includes(h))) continue;
      if (q.h.includes("near") && u.on === "*" && u.k === "a" && j !== "fireflies") continue;
      out.push({ t, j });
      any++;
    }
    if (!any) out.push({ t, j: "none" });
  }
  const win = [];
  if (d.w) SEASILL[type].forEach((a, i) => win.push({ win: i, a }));
  (HOME[type] || []).forEach((n) => {
    if (ROOMS[n].s.includes(sk)) {
      win.push({ room: n, v: 0 });
      if (type !== "bereave") win.push({ room: n, v: 1 });
    }
  });
  return { land: out, win };
};
hand = function (type, season, time) {
  const { land, win } = deals(type, season, time),
    r = rand(
      type.length * 31 +
        season.length * 7 +
        type.charCodeAt(0) * 5 +
        type.charCodeAt(1) +
        time.length * 3,
    );
  const mixd = (l) =>
    l
      .map((o) => [r(), o])
      .sort((a, b) => a[0] - b[0])
      .map((o) => o[1]);
  // every place once before any place twice
  const byT = {};
  mixd(land).forEach((o) => (byT[o.t] = byT[o.t] || []).push(o));
  const out = [];
  let ks = mixd(Object.keys(byT));
  while (ks.length) {
    for (const k of ks) {
      const l = byT[k];
      let i = l.findIndex((o) => !out.slice(-5).some((q) => q.j === o.j && o.j !== "none"));
      if (i < 0) i = 0;
      out.push(l.splice(i, 1)[0]);
    }
    ks = ks.filter((k) => byT[k].length);
    if (out.length && ks[0] === out[out.length - 1].t) ks.push(ks.shift());
  }
  const w = mixd(win),
    every = DECK[type].w === 2 ? 3 : 5,
    first = type.charCodeAt(1) % 3;
  w.forEach((o, i) => out.splice(Math.min(out.length, first + i * (every + 1)), 0, o));
  return out;
};
let M = 0;
picture = function (type, season, time, v, bare, age = FULL, skyFloor, wide = false) {
  const list = hand(type, season, time),
    i = v % list.length,
    o = list[i],
    seed =
      i * 13 +
      type.charCodeAt(0) +
      season.charCodeAt(0) * 3 +
      time.charCodeAt(1) * 5 +
      Math.floor(v / list.length) * 101,
    id = "p" + ++M;
  if (o.win != null) {
    const wet = weatherFor(type, season, null, v, seed),
      x = Object.assign(world(season, time, seed, wet, false), { moonAge: age }),
      bloom =
        type === "bereave" && (season === "fall" || season === "summer") ? "vase" : BLOOM[season];
    x.wide = wide;
    return {
      svg: roomScene(x, type, seed % 4, id, [o.a, bloom]),
      top: wallOf(x, type),
      name: "At the window, with " + (SILLN[o.a] || "") + " and " + (BLOOMN[bloom] || "flowers"),
      of: list.length,
    };
  }
  if (o.room) {
    const wet = weatherFor(type, season, null, v, seed),
      x = Object.assign(world(season, time, seed, wet, false), { moonAge: age });
    x.sk = SKY[time];
    const q = inside(x, type),
      rm = ROOMS[o.room],
      [side, across] = wide ? [-390, 1170] : [-5, 400];
    return {
      svg:
        R(side, -5, across, 860, 0, q.wall) +
        (o.room === "bed" || o.room === "kitchen" || o.room === "nook" || o.room === "hearth"
          ? R(side, 652, across, 200, 0, q.floor)
          : "") +
        rm.d(x, q, id, type === "bereave" ? 0 : o.v + (seed % 2) * 2),
      top: q.wall,
      name: rm.n,
      of: list.length,
    };
  }
  const q = TERR[o.t],
    u = SUBJ[o.j],
    // On a wide page the words are on the left, so a tree beside the picture is on its right.
    flipped = seed % 2 === 1 && o.t !== "fields" && !(wide && o.t === "branch"),
    wet = weatherAt(o.t, weatherFor(type, season, u, v, seed)),
    x = world(season, time, seed, wet, flipped);
  x.moonAge = age;
  atSea(x, q);
  x.hid = id;
  x.deck = q.h.includes("porch");
  x.floor = q.floor;
  const put = u.k === "-" ? null : q[u.k];
  if (!bare) clearSky(x, [u.sky && put && u.sky(...put), q.sky && q.sky(x)], flipped);
  // On a page whose open space is short, the sun or moon comes down until it
  // sits under the words and the switch (owner, 2026-12-18).
  if (skyFloor != null) {
    const lift = skyFloor - (x.sunPos[1] - (x.night ? 23 : x.sunPos[2]) - 12);
    if (lift > 0) x.sunPos = [x.sunPos[0], x.sunPos[1] + lift, x.sunPos[2]];
  }
  x.sunHidden = !!q.hides && x.sunPos[1] > q.hides(x.sx);
  // The highest thing going on in the sky, which the page keeps clear of its words.
  const disc = x.night ? 23 : x.sunPos[2];
  const focus = Math.min(
    x.sunHidden ? Infinity : x.sunPos[1] - disc - 12,
    ...(x.keep || []).map((b) => b[1]),
  );
  x.wide = wide;
  let s = heavens(x, id);
  const dr0 = put && !bare ? u.d(x, ...put) : (put && u.d(x, ...put), "");
  // Where the subject stands: the ground there holds it up (see SUP).
  const dr =
    dr0 && u.k === "g"
      ? `<rect data-stands="" x="${put[0]}" y="${put[1]}" width="0" height="0"/>${dr0}`
      : dr0;
  // Fireflies and balloons are near, in front of the land rather than behind it.
  const over = o.j === "fireflies" || o.j === "balloons";
  // The hills take their shapes from `x.r` as they are drawn; the land beyond
  // the edges takes the same ones, so the two meet.
  const drawnFrom = x.r,
    shapes = [];
  if (wide)
    x.r = Object.assign(
      () => {
        const next = drawnFrom();
        shapes.push(next);
        return next;
      },
      { wide },
    );
  let land = q.draw(
    x,
    u.k === "w" ? dr : "",
    u.k === "g" ? dr : "",
    u.k === "a" && !over ? dr : "",
  );
  if (over) land += dr;
  // What falls or drifts in front of the land.
  const falling = (part) => {
    let front = "";
    if (wet === "mist") front += mistOver(part, id);
    if (wet === "rain") front += rain(part, 34, q.roof);
    if (wet === "snow") front += snowfall(part, 44, q.roof);
    if (
      season === "fall" &&
      wet !== "rain" &&
      ["orchard", "garden", "pond", "city", "branch", "porch", "bridge"].includes(o.t) &&
      o.j !== "leaves"
    )
      front += leavesFalling(part);
    return front;
  };
  const front = falling(x);
  if (flipped) land = flip(land);
  if (wide) {
    // The land runs on past both edges as its own mirror image, so it meets
    // the picture without a seam, and holds nothing that is going on in it.
    const beyond = (left) => {
        let next = 0;
        const r = Object.assign(() => shapes[next++] ?? 0.5, { wide }),
          past = { ...x, beyond: true, left, r },
          still = q.draw(past, "", "", "");
        return heavens(past, id) + (flipped ? flip(still) : still) + falling(past);
      },
      clip = `clip-path="url(#e${id})"`;
    s =
      `<clipPath id="e${id}"><rect width="390" height="844"/></clipPath>` +
      s +
      // Lapped a little under the picture, so no seam shows.
      [0.8, 779.2]
        .map(
          (at) =>
            `<g transform="translate(${at} 0) scale(-1 1)"><g ${clip}>${beyond(at < 390)}</g></g>`,
        )
        .join("") +
      `<g ${clip}>${land}${front}</g>`;
  } else s += land + front;
  const nm = [q.n, u.n].filter(Boolean).join(", with ");
  return {
    svg: s,
    top: x.sk,
    name: nm[0].toUpperCase() + nm.slice(1),
    of: list.length,
    warm: WARM.has(o.t),
    focus: Number.isFinite(focus) ? Math.round(focus) : undefined,
    disc:
      x.sunHidden || wet === "rain" || wet === "snow" || (x.night && !moonShows(age))
        ? undefined
        : [x.sunPos[0], x.sunPos[1], disc],
  };
};
TERR.falls.h = ["falls"];
SUBJ.heron.on = ["fresh", "falls"];
// a heron wades at the edge; the mountain lake is deep from its near shore
SUBJ.heron.in = ["pond", "falls"];
// Where feet rest on the footbridge's gently arched deck, at a point across it.
TERR.bridge.floor = (X) => {
  const t = (X - 92) / 206;
  return 636 - 56 * t * (1 - t);
};
// Each thing is out at the hours it would be: people and their outings by day and into the
// evening, grazing flocks home by night, and the creatures that come out at night.
for (const [j, t] of Object.entries({
  skater: "ye",
  sled: "ye",
  skier: "ye",
  kite: "ye",
  picnic: "ye",
  reader: "ye",
  cart: "ye",
  parasol: "ye",
  castle: "ye",
  leaves: "ye",
  lemonade: "ye",
  dragonfly: "ye",
  butterflies: "y",
  sheep: "dye",
  dogwalk: "dye",
  bike: "dye",
  surf: "dye",
  whale: "dye",
  heron: "dye",
  gifts: "dye",
  hare: "den",
}))
  SUBJ[j].t = t;
// nobody naps outdoors in the snow
SUBJ.catnap.s = "puf";
// Outings and small flying things are out only in fair weather.
for (const j of [
  "reader",
  "dogwalk",
  "dock",
  "picnic",
  "kite",
  "cart",
  "parasol",
  "castle",
  "lemonade",
  "hikers",
  "angler",
  "balloons",
  "bunting",
  "fireflies",
  "butterflies",
  "dragonfly",
  "catnap",
  "catsits",
])
  SUBJ[j].dry = 1;
SUBJ.sail.on = ["sea", "lake"];
SUBJ.skater.on = ["pond", "lake"];
SUBJ.ducks.on = ["fresh", "falls"];
// Geese fly between lakes and fields, never over the desert.
SUBJ.geese.on = [
  "grass",
  "woods",
  "town",
  "fresh",
  "falls",
  "sea",
  "sand",
  "rows",
  "sky",
  "slope",
  "bridge",
  "roof",
];
// ---- the weather suits the place
const WARM = new Set(["desert", "dunes", "beach", "palms", "shells"]);
const weatherAt = (t, wet) => {
  // Above the clouds the sky is always clear; nothing falls on a warm place but rain.
  if (t === "clouds") return wet === "clouds" ? "clouds" : "clear";
  if (WARM.has(t) && wet === "snow") return "clouds";
  return wet;
};
// The sea never freezes: it keeps its color and the sun's path across it.
const atSea = (x, q) => {
  if (!x.ice || !q.h.includes("sea")) return;
  x.frozen = false;
  x.water = x.c.sea;
  x.waterL = x.c.seaL;
  x.waterD = x.c.seaD;
};
TERR.porch.roof = 632;
// The top of what stands on the horizon, as points left to right before mirroring: behind
// it the sun or moon is hidden, and the water shows no path of its light.
const skyline = (pts) => (lx) => {
  const i = pts.findIndex((p) => p[0] >= lx);
  if (i <= 0) return i === 0 ? pts[0][1] : 999;
  const [a, b] = [pts[i - 1], pts[i]];
  return a[1] + ((b[1] - a[1]) * (lx - a[0])) / (b[0] - a[0]);
};
TERR.lake.hides = skyline([
  [-20, 548],
  [66, 440],
  [150, 530],
  [262, 428],
  [410, 548],
]);
TERR.cliffs.hides = skyline([
  [-10, 470],
  [124, 474],
  [130, 536],
  [322, 536],
  [326, 504],
  [356, 504],
  [360, 536],
  [400, 536],
]);
TERR.harbor.hides = skyline([
  [-10, 999],
  [284, 999],
  [292, 520],
  [312, 506],
  [314, 372],
  [350, 372],
  [352, 508],
  [400, 506],
]);
TERR.harbor.sky = (x) => (x.lit ? [222, 376, 318, 436] : null);
// Where each thing in the sky is, before a picture is mirrored: the sun and moon keep clear of it.
SUBJ.plane.sky = (px, py) => [px - 200, py - 24, px + 50, py + 26];
SUBJ.birds.sky = () => [104, 386, 202, 446];
SUBJ.geese.sky = () => [100, 356, 252, 440];
SUBJ.gulls.sky = () => [76, 358, 250, 442];
SUBJ.balloons.sky = () => [
  [76, 380, 172, 512],
  [218, 350, 282, 432],
  [296, 418, 340, 472],
];
SUBJ.fireworks.sky = () => [
  [48, 338, 172, 462],
  [210, 378, 314, 482],
  [154, 310, 234, 390],
];
SUBJ.kite.sky = (px) => [px + 68, 366, px + 152, 496];
// Moves the sun or moon sideways until its disc and a margin clear every box.
const clearSky = (x, boxes, flipped) => {
  const keep = boxes
    .filter(Boolean)
    .flatMap((b) => (Array.isArray(b[0]) ? b : [b]))
    .map((b) => (flipped ? [390 - b[2], b[1], 390 - b[0], b[3]] : b));
  x.keep = keep;
  if (!keep.length) return;
  const [mx, my, mr] = x.sunPos,
    disc = x.night ? 23 : mr,
    room = disc + 14,
    gap = (cx, cy) =>
      Math.min(
        ...keep.map((b) =>
          Math.hypot(Math.max(b[0] - cx, 0, cx - b[2]), Math.max(b[1] - cy, 0, cy - b[3])),
        ),
      );
  if (gap(mx, my) >= room) return;
  // Only sideways, nearest first: higher up, the sun would sit under the words.
  const spots = Array.from({ length: 25 }, (_, i) => [
    disc + 8 + ((374 - 2 * disc) * i) / 24,
    my,
  ]).sort((a, b) => Math.abs(a[0] - mx) - Math.abs(b[0] - mx));
  const best =
    spots.find(([cx, cy]) => gap(cx, cy) >= room) ??
    spots.reduce((a, b) => (gap(...b) > gap(...a) ? b : a));
  if ((best[0] - 195) * (mx - 195) < 0) x.sh = -x.sh;
  x.sunPos = [best[0], best[1], mr];
  x.sx = flipped ? 390 - best[0] : best[0];
};
// one place and one thing, chosen by hand
const place = (t, j, season, time, seed) => {
  const q = TERR[t],
    u = SUBJ[j],
    x = world(season, time, seed, season === "winter" && time === "day" ? "snow" : "clear", false),
    id = "y" + ++M;
  let s = heavens(x, id);
  const put = u.k === "-" ? null : q[u.k],
    dr = put ? u.d(x, ...put) : "";
  return {
    svg: s + q.draw(x, u.k === "w" ? dr : "", u.k === "g" ? dr : "", u.k === "a" ? dr : ""),
    name: ((n) => n[0].toUpperCase() + n.slice(1))([q.n, u.n].filter(Boolean).join(", with ")),
  };
};

const wallOf = (x, type) =>
  x.night
    ? mix(WALL[type], "#2A2F5C", 0.82)
    : x.time === "evening"
      ? mix(WALL[type], "#B98FA8", 0.22)
      : WALL[type];
export { picture, hand, WET_DECK };
// What a holiday's own scene is drawn with (`holiday-scenes.ts`).
export {
  world,
  heavens,
  T as things,
  P,
  L,
  O,
  E,
  R,
  SUP,
  at,
  mix,
  rand,
  smooth,
  shade,
  cloud,
  flip,
};
