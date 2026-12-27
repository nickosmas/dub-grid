import type { HolidayArt } from "@dubgrid/domain";

// What falls or drifts across Home's whole top on a day worth a word: snow
// in winter, confetti at New Year, hearts, shamrocks, petals, leaves (owner,
// 2026-12-20). It lies behind everything, spread evenly from edge to edge,
// and turns faint wherever there's text so the words stay easy to read, and
// further from the drawing, so the eye stays on the picture (owner,
// 2026-12-20).
// `hero-ambient.test.ts` holds every piece to the drawings' visibility bar
// on the top of its wash, light and dark.

/** A rectangle in the layer's own points, where Home's text sits. */
export type AmbientRect = { x: number; y: number; width: number; height: number };

/**
 * A whole page's lower part, below its top: pieces are barely there behind the
 * form, down to `formFoot`, and clear again under it to the page's end.
 * `colors` replace the day's own where the ground is pale. `across`, `from` is
 * how far in from the left the form's half starts, on a page opened out.
 */
export type AmbientPage = {
  from: number;
  formFoot: number;
  colors: readonly string[] | null;
  across?: boolean;
  /** Small marks nothing may fall behind, such as page dots. */
  clear?: readonly AmbientRect[];
  /** Where the ground is pale, for a ground neither down nor across. Replaces `from`. */
  pale?: (x: number, y: number) => boolean;
};

const CREAM = "#FFF6E0";
const GOLD = "#FFD36E";

/** How faint a piece is over text. */
export const AMBIENT_OVER_TEXT = 0.28;
// Clear space kept around text, so a piece just beside a word is faint too.
const TEXT_MARGIN = 6;
// The lowest share of the top that keeps full strength; below it pieces fade,
// as the wash itself fades into the page.
const FADE_FROM = 0.62;
const FADE_TO = 0.12;
// Full strength within NEAR of the drawing's edge, then fading over REACH to
// AWAY, the faintest a piece gets far from it.
const NEAR = 16;
const REACH = 170;
export const AMBIENT_AWAY = 0.35;
/** Behind a page's form, and under it: on its pale ground, and on a dark one. */
export const AMBIENT_BEHIND_FORM = 0.16;
export const AMBIENT_FOOT = { pale: 0.6, dark: 0.35 } as const;
// Spreads every kind wider than its own spacing: half as many pieces, so the
// top reads as a light scatter rather than a flurry (owner, 2026-12-20).
const SPARSENESS = 1.4;

const n = (v: number) => Number(v.toFixed(1));

type Piece = (color: string, size: number, turn: number) => string;
type Kind = { piece: Piece; colors: readonly string[]; spacing: number; sizes: readonly number[] };

const dot: Piece = (color, size) => `<circle r="${size}" fill="${color}"/>`;
const spokes = (color: string, arm: (r: number) => string) =>
  [0, 60, 120, 180, 240, 300]
    .map(
      (r) =>
        `<path transform="rotate(${r})" d="${arm(r)}" stroke="${color}" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join("");
// Five kinds of snow crystal (owner, 2026-12-20), each with six arms: plain,
// feathered with Vs along each arm, tipped with a bead, barred near the tip,
// and a solid six-point star.
const CRYSTALS: readonly ((color: string, r: number) => string)[] = [
  (color, r) => spokes(color, () => `M0 0V${n(-r)}`),
  (color, r) =>
    spokes(
      color,
      () =>
        `M0 0V${n(-r)}M0 ${n(-r * 0.45)}L${n(-r * 0.28)} ${n(-r * 0.72)}M0 ${n(-r * 0.45)}L${n(r * 0.28)} ${n(-r * 0.72)}`,
    ),
  (color, r) =>
    spokes(color, () => `M0 0V${n(-r * 0.8)}`) +
    [0, 60, 120, 180, 240, 300]
      .map((d) => {
        const a = (d * Math.PI) / 180;
        return `<circle cx="${n(Math.sin(a) * r * 0.85)}" cy="${n(-Math.cos(a) * r * 0.85)}" r="${n(r * 0.16)}" fill="${color}"/>`;
      })
      .join(""),
  (color, r) => spokes(color, () => `M0 0V${n(-r)}M${n(-r * 0.24)} ${n(-r * 0.66)}H${n(r * 0.24)}`),
  (color, r) => {
    const points = Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      const radius = i % 2 ? r * 0.42 : r;
      return `${n(Math.sin(a) * radius)} ${n(-Math.cos(a) * radius)}`;
    });
    return `<path d="M${points.join("L")}Z" fill="${color}"/>`;
  },
];
// A crystal stands this many times a soft flake's size, big enough to tell its kind.
const CRYSTAL = 3.6;
const snow: Piece = (color, size, turn) => {
  // One piece in five is a crystal, of any kind; the rest fall as soft round
  // flakes. Counted in fives, which fall out of step with how pieces spread
  // across (halves) and down (thirds), so crystals land all over.
  const step = Math.round(turn);
  if (step % 5 !== 0) return dot(color, size, turn);
  const crystal = CRYSTALS[Math.floor(step / 5) % CRYSTALS.length]!;
  return `<g transform="rotate(${step % 60})">${crystal(color, size * CRYSTAL)}</g>`;
};
const confetto: Piece = (color, size, turn) =>
  Math.round(turn) % 3 === 0
    ? dot(color, size * 0.9, turn)
    : `<rect x="${n(-size * 0.7)}" y="${n(-size * 1.4)}" width="${n(size * 1.4)}" height="${n(size * 2.8)}" rx="0.6" fill="${color}" transform="rotate(${n(turn)})"/>`;
const sparkle: Piece = (color, size) => {
  const r = size * 2;
  return `<path d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="${color}"/>`;
};
// A firework burst: rays from a bright center, each ending in a spark.
const burst = (color: string, r: number, turn: number) =>
  Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 + (turn * Math.PI) / 180;
    const len = r * (i % 2 ? 0.78 : 1);
    const [c, sn] = [Math.cos(a), Math.sin(a)];
    return (
      `<path d="M${n(c * r * 0.22)} ${n(sn * r * 0.22)}L${n(c * len)} ${n(sn * len)}" stroke="${color}" stroke-width="1.2" stroke-linecap="round"/>` +
      `<circle cx="${n(c * len)}" cy="${n(sn * len)}" r="1.1" fill="${color}"/>`
    );
  }).join("") + `<circle r="${n(r * 0.14)}" fill="${color}"/>`;
// After dark on New Year's and the Fourth, two pieces in five are firework
// bursts, counted in fives as the snow's crystals are, and the rest twinkle
// (owner, 2026-12-20).
const BURST = 4.8;
const isBurst = (turn: number) => [1, 3].includes(Math.round(turn) % 5);
const fireworks: Piece = (color, size, turn) =>
  isBurst(turn) ? burst(color, size * BURST, turn) : sparkle(color, size, turn);
const star: Piece = (color, size, turn) => {
  const r = size * 2.2;
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5 + (turn * Math.PI) / 180;
    const radius = i % 2 ? r * 0.42 : r;
    return `${n(Math.cos(a) * radius)} ${n(Math.sin(a) * radius)}`;
  });
  return `<path d="M${points.join("L")}Z" fill="${color}"/>`;
};
const heart: Piece = (color, size, turn) =>
  `<path transform="rotate(${n(turn / 4)}) scale(${n(size / 7)})" d="M0 -2C-2-7-9-7-9-1C-9 3-4 6 0 9C4 6 9 3 9-1C9-7 2-7 0-2Z" fill="${color}"/>`;
const shamrock: Piece = (color, size, turn) =>
  `<g transform="rotate(${n(turn)}) scale(${n(size / 7)})">` +
  [0, 120, 240]
    .map(
      (r) =>
        `<path transform="rotate(${r})" d="M0 0C-2-3-7-4-7-8C-7-11-3-12 0-9C3-12 7-11 7-8C7-4 2-3 0 0Z" fill="${color}"/>`,
    )
    .join("") +
  `<path d="M0 1Q2 7 5 11" stroke="${color}" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>`;
const petal: Piece = (color, size, turn) =>
  `<path transform="rotate(${n(turn)})" d="M0 ${n(-size * 1.6)}C${n(size)} ${n(-size * 0.8)} ${n(size)} ${n(size * 0.8)} 0 ${n(size * 1.6)}C${n(-size * 0.6)} ${n(size * 0.6)} ${n(-size * 0.6)} ${n(-size * 0.6)} 0 ${n(-size * 1.6)}Z" fill="${color}"/>`;
const leaf: Piece = (color, size, turn) =>
  `<g transform="rotate(${n(turn)}) scale(${n(size / 6)})"><path d="M0-10C6-8 8-2 6 4C4 8 1 9 0 10C-1 9-4 8-6 4C-8-2-6-8 0-10Z" fill="${color}"/><path d="M0 9V13" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/></g>`;
const bat: Piece = (color, size, turn) =>
  `<path transform="rotate(${n(turn / 6)}) scale(${n(size / 6)})" d="M0 0C-2-3-4-3-5-1C-6-4-10-5-13-4C-11-3-10-1-10 1C-8 0-6 1-5 2C-4 1-2 1 0 3C2 1 4 1 5 2C6 1 8 0 10 1C10-1 11-3 13-4C10-5 6-4 5-1C4-3 2-3 0 0Z" fill="${color}"/>`;

// How far each piece reaches from its center, so no two touch and none
// lies on the drawing (owner, 2026-12-20).
const PIECE_REACH = new Map<Piece, (size: number, turn: number) => number>([
  [dot, (size) => size],
  [snow, (size, turn) => (Math.round(turn) % 5 === 0 ? size * CRYSTAL : size)],
  [confetto, (size) => size * 1.6],
  [sparkle, (size) => size * 2],
  [star, (size) => size * 2.2],
  [fireworks, (size, turn) => (isBurst(turn) ? size * BURST : size * 2)],
  [heart, (size) => size * 1.4],
  [shamrock, (size) => size * 1.9],
  [petal, (size) => size * 1.6],
  [leaf, (size) => size * 2.2],
  [bat, (size) => size * 2.2],
]);
// The clear space kept between two pieces, and between a piece and the drawing.
const GAP = 3;

const SNOW: Kind = {
  piece: snow,
  colors: [CREAM, "#FFFFFF", "#DDF0FF"],
  spacing: 30,
  sizes: [1.4, 2.2, 1.8, 2.8, 1.5],
};
const CONFETTI: Kind = {
  piece: confetto,
  colors: [GOLD, "#FFB4C4", "#9FE3C8", CREAM],
  spacing: 38,
  sizes: [2.2, 2.8, 2.4],
};
const NIGHT_SPARKS: Kind = {
  piece: sparkle,
  colors: [GOLD, CREAM],
  spacing: 40,
  sizes: [1.6, 2.4, 2, 3],
};

const FIREWORKS = (colors: readonly string[]): Kind => ({
  piece: fireworks,
  colors,
  spacing: 40,
  sizes: [1.6, 2.4, 2, 3],
});

function kindFor(art: HolidayArt, night: boolean): Kind | null {
  switch (art) {
    case "winter":
    case "christmas_eve":
    case "christmas":
    case "holidays":
      return SNOW;
    case "new_years_day":
    case "new_years_eve":
      return night ? FIREWORKS([GOLD, CREAM, "#FFB4C4", "#9FE3C8"]) : CONFETTI;
    case "valentines_day":
      return {
        piece: heart,
        colors: ["#FFC2D6", CREAM, "#FF8FAB"],
        spacing: 54,
        sizes: [3.6, 5, 4.2],
      };
    case "st_patricks_day":
      return {
        piece: shamrock,
        colors: ["#B8F0B0", "#8EE08A", CREAM],
        spacing: 58,
        sizes: [3.6, 5, 4.2],
      };
    case "spring":
    case "easter":
      return {
        piece: petal,
        colors: ["#FFD6E6", CREAM, "#FFE9A8"],
        spacing: 40,
        sizes: [3, 4, 3.5],
      };
    case "summer":
      return night
        ? { piece: dot, colors: ["#F4FF9A", "#FFF3B0"], spacing: 46, sizes: [1.8, 2.6, 2.2] }
        : { piece: sparkle, colors: [CREAM, GOLD], spacing: 46, sizes: [1.6, 2.4, 2] };
    case "independence_day":
      return night
        ? FIREWORKS([CREAM, "#FFB0B8", "#B8D4FF"])
        : { piece: star, colors: [CREAM, "#FFB0B8", "#B8D4FF"], spacing: 46, sizes: [2, 2.8, 2.4] };
    case "labor_day":
      return night
        ? NIGHT_SPARKS
        : { piece: star, colors: [CREAM, "#FFB0B8", "#B8D4FF"], spacing: 46, sizes: [2, 2.8, 2.4] };
    case "fall":
    case "thanksgiving":
      return {
        piece: leaf,
        colors: ["#FFC36B", "#F2B06A", "#FFE0A0"],
        spacing: 56,
        sizes: [3.8, 5, 4.4],
      };
    case "halloween":
      return night
        ? { piece: bat, colors: [CREAM, "#E6D6FF"], spacing: 62, sizes: [5, 6.5, 5.5] }
        : { piece: leaf, colors: ["#FFB060", "#FFD08A", CREAM], spacing: 56, sizes: [3.8, 5, 4.4] };
    case "leap_day":
      return null;
  }
}

/** The pieces' colors for a day, for the visibility test. */
export function heroAmbientColors(art: HolidayArt, night: boolean): readonly string[] {
  return kindFor(art, night)?.colors ?? [];
}

const halton = (index: number, base: number) => {
  let [r, f] = [0, 1 / base];
  for (let k = index; k > 0; k = Math.floor(k / base), f /= base) r += f * (k % base);
  return r;
};

const distance = (x: number, y: number, rect: AmbientRect) =>
  Math.hypot(
    Math.max(rect.x - x, 0, x - rect.x - rect.width),
    Math.max(rect.y - y, 0, y - rect.y - rect.height),
  );

const nearness = (x: number, y: number, focus: AmbientRect | null) => {
  if (!focus) return 1;
  const past = Math.max(0, distance(x, y, focus) - NEAR);
  return AMBIENT_AWAY + (1 - AMBIENT_AWAY) * Math.max(0, 1 - past / REACH);
};

const within = (x: number, y: number, rect: AmbientRect) =>
  x >= rect.x - TEXT_MARGIN &&
  x <= rect.x + rect.width + TEXT_MARGIN &&
  y >= rect.y - TEXT_MARGIN &&
  y <= rect.y + rect.height + TEXT_MARGIN;

/**
 * The layer behind Home's top for a day, `width` by `height` points, as a
 * whole `<svg>`; null on a day with none. Pieces over any of `text` are faint,
 * and fainter the further they are from `focus`, the drawing. No piece
 * touches another or lies on the drawing, which has its own. `page` carries the
 * layer down a whole page with a form on it.
 */
export function heroAmbient(
  art: HolidayArt,
  night: boolean,
  width: number,
  height: number,
  text: readonly AmbientRect[],
  focus: AmbientRect | null = null,
  page: AmbientPage | null = null,
): string | null {
  const kind = kindFor(art, night);
  if (!kind || width <= 0 || height <= 0) return null;
  const gap = kind.spacing * SPARSENESS;
  const count = Math.round((width * height) / (gap * gap));
  // Placed pieces filed by grid cell, so each new piece is checked only
  // against its neighbors: a tall layer stays linear, not quadratic.
  const cell = gap;
  const grid = new Map<string, { x: number; y: number; reach: number }[]>();
  let widest = 0;
  const crowded = (x: number, y: number, reach: number) => {
    const span = Math.ceil((reach + widest + GAP) / cell);
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let gx = cx - span; gx <= cx + span; gx += 1) {
      for (let gy = cy - span; gy <= cy + span; gy += 1) {
        const near = grid.get(`${gx},${gy}`);
        if (
          near?.some((other) => Math.hypot(other.x - x, other.y - y) < reach + other.reach + GAP)
        ) {
          return true;
        }
      }
    }
    return false;
  };
  const pieces: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = halton(i + 1, 2) * width;
    const y = halton(i + 1, 3) * height;
    const size = kind.sizes[i % kind.sizes.length]!;
    const turn = (i * 47) % 360;
    const reach = PIECE_REACH.get(kind.piece)!(size, turn);
    if (focus && distance(x, y, focus) < reach + GAP) continue;
    if (crowded(x, y, reach)) continue;
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    grid.set(key, [...(grid.get(key) ?? []), { x, y, reach }]);
    widest = Math.max(widest, reach);
    if (page?.clear?.some((rect) => distance(x, y, rect) < reach + GAP)) continue;
    const color = kind.colors[i % kind.colors.length]!;
    const at = `<g transform="translate(${n(x)} ${n(y)})"`;
    const overText = text.some((rect) => within(x, y, rect)) ? AMBIENT_OVER_TEXT : 1;
    if (page && (page.pale ? page.pale(x, y) : (page.across ? x : y) > page.from)) {
      const foot = page.colors ? AMBIENT_FOOT.pale : AMBIENT_FOOT.dark;
      const opacity = Math.min(overText, y < page.formFoot ? AMBIENT_BEHIND_FORM : foot);
      const own = page.colors ? page.colors[pieces.length % page.colors.length]! : color;
      pieces.push(`${at} opacity="${opacity}">${kind.piece(own, size, turn)}</g>`);
      continue;
    }
    const fade =
      page || y <= height * FADE_FROM
        ? 1
        : 1 - (1 - FADE_TO) * ((y - height * FADE_FROM) / (height * (1 - FADE_FROM)));
    const opacity = Math.min(fade, nearness(x, y, focus), overText);
    pieces.push(`${at} opacity="${n(opacity * 100) / 100}">${kind.piece(color, size, turn)}</g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}">${pieces.join("")}</svg>`;
}
