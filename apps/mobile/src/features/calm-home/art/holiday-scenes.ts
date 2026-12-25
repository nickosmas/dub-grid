import * as motif from "../../dashboard/art/holiday-art";
import { holidaySky, type SceneHoliday } from "./holiday-skies";
import { FULL, moonLit, moonShows } from "./moon";
import {
  E,
  L,
  O,
  P,
  R,
  SUP,
  at,
  cloud,
  heavens,
  mix,
  rand,
  shade,
  smooth,
  things,
  world,
  type DrawnPicture,
  type PictureSeason,
  type PictureTime,
  type Setting,
} from "./scenery";

/**
 * A holiday's calm picture is a whole place dressed for the day, its sky and
 * far land in the day's own colors, rather than an ordinary place with a touch
 * in its sky (owner, 2026-12-24). Everything is drawn once, at one size: land
 * runs from `from` to `to`, past the picture's sides where a page is wide or
 * short, and holds each one-of-a-kind thing only in the middle.
 */
type Stage = Setting & {
  /** The sky's color at the horizon, which far land takes on. */
  low: string;
  from: number;
  to: number;
  /** The year New Year's shows. */
  year: number;
  /** The sun or moon in the scene's own units, which nothing falling lands on. */
  disc: readonly [x: number, y: number, r: number] | null;
};

const WIDTH = 390;
const FLOOR = 700;
/** The highest anything in a scene reaches; `holiday-scenes.test.ts` holds each to it. */
export const SCENE_TOP = 324;
/** Far enough down that a scene drawn smaller still reaches the picture's last row. */
const DEEP = 1500;

const RED = "#D23B43";
const GREEN = "#2F8A5A";
const GOLD = "#F6C24A";
const CREAM = "#FFF6E6";
const WHITE = "#FFFFFF";
const BULBS = ["#FF6B5E", "#FFD25A", "#5CC58A", "#6BA8FF"] as const;
const PARTY = ["#E0406E", "#F6C24A", "#4C8FD0", "#3FAE7E", "#9A6FD8"] as const;

const f1 = (value: number) => Math.round(value * 10) / 10;
const pick = <Item>(items: readonly Item[], index: number) =>
  items[((index % items.length) + items.length) % items.length]!;
const turn = (x: number, y: number, scale: number, angle: number, inner: string) =>
  `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(angle)}) scale(${f1(scale * 100) / 100})">${inner}</g>`;
const mirror = (inner: string) => `<g transform="scale(-1 1)">${inner}</g>`;
const each = <Item>(items: readonly Item[], draw: (item: Item, index: number) => string) =>
  items.map(draw).join("");
/** A soft light of its own, fading by steps. */
const light = (x: number, y: number, r: number, color: string, opacity = 0.2) =>
  O(x, y, r, color, opacity * 0.6) + O(x, y, r * 0.6, color, opacity);

/** What stands at a point: its shadow, a mark that the ground there holds it up, and itself. */
const stand = (x: Stage, px: number, py: number, scale: number, width: number, inner: string) =>
  shade(x, px, py, width) +
  `<rect data-stands="" x="${px}" y="${py}" width="0" height="0"/>` +
  at(px, py, scale, inner);

// ---- land that runs the whole width

/** Land under a line through `heights`, spread over the picture and mirrored on past its sides. */
function land(x: Stage, heights: readonly number[], color: string): string {
  const last = heights.length - 1;
  const step = WIDTH / last;
  const points: [number, number][] = [];
  for (let i = Math.floor(x.from / step) - 1; i <= Math.ceil(x.to / step) + 1; i += 1) {
    const fold = ((i % (2 * last)) + 2 * last) % (2 * last);
    points.push([i * step, heights[fold <= last ? fold : 2 * last - fold]!]);
  }
  return P(`${smooth(points)}V${DEEP}H${f1(points[0]![0])}Z`, color);
}
/** Land far off takes on the light low in the sky, as it does outdoors. */
const far = (x: Stage, y: number, color: string) =>
  mix(color, x.low, Math.max(0, Math.min(0.5, (604 - y) / 220)) * (x.night ? 0.8 : 1));
const hills = (x: Stage, y: number, rise: number, count: number, color: string) =>
  land(
    x,
    Array.from(
      { length: count + 1 },
      (_, i) => y + (i % 2 ? 1 : -1) * rise * (0.45 + 0.55 * x.r()),
    ),
    far(x, y, color),
  );
const water = (x: Stage, y: number, rise: number, count: number, color: string) =>
  land(
    x,
    Array.from({ length: count * 2 + 1 }, (_, i) => y + (i % 2 ? rise : -rise)),
    color,
  );

/** Things strewn over the whole width: `count` to a picture's width, the same wherever they lie. */
function strew(
  x: Stage,
  count: number,
  seed: number,
  draw: (across: number, random: () => number, index: number) => string,
): string {
  let drawn = "";
  for (let tile = Math.floor(x.from / WIDTH); tile * WIDTH < x.to; tile += 1) {
    const random = rand(seed + tile * 7);
    for (let i = 0; i < count; i += 1) drawn += draw(tile * WIDTH + random() * WIDTH, random, i);
  }
  return drawn;
}
/** Things set `gap` apart over the whole width. */
function row(
  x: Stage,
  gap: number,
  start: number,
  draw: (across: number, index: number) => string,
) {
  let drawn = "";
  for (let i = Math.floor((x.from - start) / gap); start + i * gap < x.to; i += 1)
    drawn += draw(start + i * gap, i);
  return drawn;
}

const forest = (x: Stage, y: number, color: string) => {
  const tint = far(x, y - 24, color);
  const trees = row(x, 19, -10, (a, i) => {
    const random = rand(900 + i);
    const h = 30 + random() * 26;
    const px = a + random() * 7;
    return P(`M${f1(px)} ${f1(y - h)}L${f1(px + h * 0.32)} ${y + 8}H${f1(px - h * 0.32)}Z`, tint);
  });
  return trees + R(x.from, y + 4, x.to - x.from, 60, 0, tint);
};
/** On a wide page the words stand over the land's left side, so nothing falls behind them. */
const behindWords = (px: number, y: number) => px < 0 && y < 420;
const snowfall = (x: Stage) =>
  strew(x, 46, 12, (px, random) => {
    const y = 360 + random() * 330;
    const r = 1.3 + random() * 1.9;
    if (behindWords(px, y)) return "";
    if (x.disc && Math.hypot(px - x.disc[0], y - x.disc[1]) < x.disc[2] + 6) return "";
    return O(px, y, r, x.night ? "#E6ECFA" : WHITE, 0.95);
  });
const pickets = (x: Stage, from: number, to: number, y: number, h: number) => {
  const paint = x.k(WHITE);
  const posts = row(x, 15, 0, (px) =>
    px < from || px + 9 > to
      ? ""
      : P(`M${px} ${y}V${y - h + 5}L${px + 4.5} ${y - h}L${px + 9} ${y - h + 5}V${y}Z`, paint),
  );
  const rail = (up: number) => R(from, y - h * up, to - from, 4, 1, paint);
  return rail(0.72) + rail(0.32) + posts;
};

// ---- things that stand in it

const snowOf = (x: Stage) => (x.night ? "#DCE4F5" : WHITE);
const lampOf = (x: Stage) => (x.lit ? "#FFD98A" : "#FFF1CF");

/** Bulbs along a cord that hangs between two points, lit after dark. */
function bulbs(
  x: Stage,
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
  sag: number,
  count: number,
  colors: readonly string[] = BULBS,
) {
  const cord = L(
    `M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + sag * 2} ${x1} ${y1}`,
    x.night ? "#0F1838" : "#5C6B8C",
    1.5,
  );
  return (
    cord +
    Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t) + 4;
      const color = pick(colors, i);
      return (x.lit ? O(px, py, 8.8, color, 0.28) : "") + O(px, py, 3.4, color);
    }).join("")
  );
}

/** A trimmed tree, 230 tall, snow on its boughs. */
function trimmedTree(x: Stage) {
  // Deeper against the evening's glow, paler against the dark.
  const [green, deep] = (
    x.night ? ["#7FD0A2", "#4F9F77"] : x.lit ? ["#2A6E4E", "#1D553B"] : ["#54A57D", "#3A805D"]
  ).map((hex) => x.k(hex)) as [string, string];
  const tier = (y: number, w: number, h: number, color: string) =>
    P(
      `M0 ${y - h}C${w * 0.3} ${y - h * 0.5} ${w * 0.7} ${y - h * 0.12} ${w} ${y}C${w * 0.6} ${y + 9} ${w * 0.3} ${y + 3} 0 ${y + 10}C${-w * 0.3} ${y + 3} ${-w * 0.6} ${y + 9} ${-w} ${y}C${-w * 0.7} ${y - h * 0.12} ${-w * 0.3} ${y - h * 0.5} 0 ${y - h}Z`,
      color,
    );
  const snow = (y: number, w: number, h: number) =>
    P(
      `M0 ${y - h}C${w * 0.3} ${y - h * 0.5} ${w * 0.5} ${y - h * 0.25} ${w * 0.66} ${y - h * 0.14}C${w * 0.4} ${y - h * 0.2} ${w * 0.3} ${y - h * 0.3} ${w * 0.16} ${y - h * 0.42}C0 ${y - h * 0.3} ${-w * 0.1} ${y - h * 0.5} ${-w * 0.18} ${y - h * 0.42}C${-w * 0.1} ${y - h * 0.7} 0 ${y - h} 0 ${y - h}Z`,
      snowOf(x),
      0.92,
    );
  const garland = (y: number, w: number, color: string) =>
    L(`M${-w} ${y - 7}Q${-w * 0.1} ${y + 13} ${w} ${y - 13}`, x.k(color), 3.4);
  const balls = [
    [-48, -32],
    [-20, -22],
    [14, -26],
    [46, -34],
    [-36, -72],
    [-6, -60],
    [28, -76],
    [-24, -112],
    [8, -104],
    [24, -120],
    [-10, -146],
    [12, -156],
  ] as const;
  const under = (y: number, w: number) => E(0, y + 5, w * 0.62, 6, deep);
  return (
    SUP(
      R(-9, -24, 18, 24, 2, x.k("#4A2C1E")) +
        tier(-18, 78, 86, green) +
        tier(-66, 64, 78, green) +
        tier(-112, 49, 68, green) +
        tier(-152, 34, 56, green),
    ) +
    under(-62, 58) +
    under(-108, 44) +
    under(-148, 30) +
    snow(-66, 64, 78) +
    snow(-112, 49, 68) +
    snow(-152, 34, 56) +
    garland(-34, 56, GOLD) +
    garland(-80, 46, RED) +
    garland(-124, 33, GOLD) +
    each(balls, ([a, b], i) => {
      const color = pick(BULBS, i);
      return (
        (x.lit ? O(a, b, 12, color, 0.32) : "") +
        O(a, b, 5.2, color) +
        O(a - 1.6, b - 1.6, 1.5, WHITE, 0.8)
      );
    }) +
    (x.lit ? light(0, -212, 34, "#FFE08A", 0.4) : "") +
    motif.star5(0, -212, 17, "#FFCF4A")
  );
}

/** A home dressed for the day, 152 wide and 134 tall. */
function house(
  x: Stage,
  { wall, roof, door, snowy }: { wall: string; roof: string; door: string; snowy?: boolean },
) {
  const trim = x.k(WHITE);
  const window = (a: number) =>
    R(a - 3, -55, 34, 32, 2, trim) +
    R(a, -52, 28, 26, 1, lampOf(x)) +
    L(`M${a + 14}-52V-26M${a}-39H${a + 28}`, trim, 2);
  return (
    R(30, -134, 15, 36, 1, x.k("#B0695A")) +
    (snowy ? R(27, -139, 21, 8, 4, snowOf(x)) : "") +
    SUP(R(-62, -74, 124, 74, 2, x.k(wall)) + P("M-62-72L0-122L62-72Z", x.k(wall))) +
    P("M-76-66L0-130L76-66L66-60L0-112L-66-60Z", snowy ? snowOf(x) : x.k(roof)) +
    (x.lit ? O(-34, -36, 34, "#FFD98A", 0.18) + O(34, -36, 34, "#FFD98A", 0.18) : "") +
    window(-50) +
    window(22) +
    R(-13, -46, 26, 46, 2, x.k(door)) +
    O(8, -22, 1.8, x.k(GOLD)) +
    O(0, -86, 9, lampOf(x)) +
    L("M-9-86H9M0-95V-77", trim, 1.8) +
    (snowy
      ? `<circle cx="0" cy="-32" r="7" fill="none" stroke="${x.k(GREEN)}" stroke-width="4.4"/>` +
        O(0, -25, 2.6, x.k(RED)) +
        bulbs(x, [-72, -62], [0, -122], 2, 7) +
        bulbs(x, [0, -122], [72, -62], 2, 7)
      : "")
  );
}

function lampPost(x: Stage, bow?: string) {
  const iron = x.k("#39466A");
  return (
    (x.lit ? light(0, -92, 30, "#FFD98A", 0.35) : "") +
    R(-2.5, -84, 5, 84, 2, iron) +
    R(-7, -6, 14, 6, 2, iron) +
    P("M-8-84H8L11-104H-11Z", lampOf(x)) +
    P("M-13-103H13L0-114Z", iron) +
    (bow
      ? P("M0-74C-8-84-16-80-12-72C-10-66-4-70 0-74C4-70 10-66 12-72C16-80 8-84 0-74Z", x.k(bow))
      : "")
  );
}

const gifts = (x: Stage, boxes: readonly (readonly [number, number, number, string, string])[]) =>
  each(boxes, ([px, py, scale, paper, ribbon]) =>
    stand(x, px, py, scale, 20 * scale, things.gift(x, x.k(paper), x.k(ribbon))),
  );

/** A round-crowned tree in bloom or in its fall colors. */
const crown = (x: Stage, colors: readonly string[]) =>
  SUP(L("M0 0V-54M0-30L-22-58M0-36L22-62", x.k("#8A6A58"), 9)) +
  each(
    [
      [0, -92, 34],
      [-32, -74, 27],
      [32, -74, 27],
      [-16, -108, 24],
      [18, -110, 24],
    ] as const,
    ([a, b, r], i) => O(a, b, r, x.k(pick(colors, i))),
  );

const heartTree = (x: Stage, leaf: string, small: string) =>
  SUP(R(-6, -62, 12, 62, 3, x.k("#8A6A58"))) +
  at(0, -190, 4.6, motif.heart(x.k(leaf))) +
  each(
    [
      [-20, -168, 1.3],
      [24, -150, 1],
      [4, -120, 0.9],
    ] as const,
    ([a, b, scale]) => at(a, b, scale, motif.heart(x.k(small))),
  );

const bench = (x: Stage) => {
  const wood = x.k("#B07A55");
  return (
    SUP(R(-46, -26, 92, 7, 2, wood) + R(-46, -52, 92, 8, 2, wood) + R(-46, -40, 92, 8, 2, wood)) +
    L("M-36 0V-54M36 0V-54", x.k("#4A5270"), 4.6)
  );
};

const mailbox = (x: Stage) => {
  const flag = x.k(GOLD);
  return (
    SUP(R(-3, -50, 6, 50, 1, x.k("#8A6A58"))) +
    P("M-24-48V-68C-24-84 24-84 24-68V-48Z", x.k("#D8385F")) +
    at(0, -74, 0.62, motif.heart(x.k("#FFF6F2"))) +
    R(24, -82, 4, 22, 1, flag) +
    R(24, -82, 13, 8, 1, flag)
  );
};

const tulip = (x: Stage, px: number, py: number, scale: number, color: string) =>
  at(px, py - 40 * scale, scale, motif.tulip(x.k(color), x.k("#5FA36C")));

const pumpkin = (x: Stage, px: number, py: number, scale: number, color = "#F09A4A") =>
  stand(
    x,
    px,
    py,
    scale,
    24 * scale,
    at(0, -17, 1, motif.pumpkin(x.k(color), x.k("#C9661E"), x.k("#5E8F4A"))),
  );

const lantern = (x: Stage, px: number, py: number, scale: number) =>
  (x.lit ? light(px, py - 16 * scale, 44 * scale, "#FFB84A", 0.4) : "") +
  stand(
    x,
    px,
    py,
    scale,
    24 * scale,
    at(
      0,
      -17,
      1,
      motif.jackOLantern(
        x.night ? "#F08A30" : "#F08C3A",
        x.k("#5E8F4A"),
        x.lit ? "#FFE58A" : "#5A2A0C",
      ),
    ),
  );

const balloon = (x: Stage, px: number, py: number, scale: number, color: string) =>
  at(px, py, scale, motif.balloon(x.k(color), x.night ? "#C9D2EE" : "#5C6B8C"));

/** The year in big lit numerals, standing on the snow at 676. */
const numerals = (x: Stage) =>
  shade(x, 195, 676, 130) +
  `<rect data-stands="" x="195" y="676" width="0" height="0"/>` +
  at(
    195,
    640,
    1.06,
    each(String(x.year).split(""), (digit, i) => {
      const across = -81 + i * 54;
      return (
        (x.lit ? light(across, 0, 44, "#FFD25A", 0.22) : "") +
        motif.glyph(digit, across, 0, 1.62, x.night ? "#FFC83E" : "#C98412", 13) +
        motif.glyph(digit, across, 0, 1.62, "#FFF3C4", 3)
      );
    }),
  );

const partyBalloons = (x: Stage) =>
  balloon(x, 50, 608, 1.05, "#E0406E") +
  balloon(x, 28, 627, 0.9, "#F6C24A") +
  balloon(x, 344, 608, 1.05, "#4C8FD0") +
  balloon(x, 366, 628, 0.9, "#9A6FD8");

const paper = (px: number, py: number, w: number, h: number, angle: number, color: string) =>
  `<rect x="${f1(px)}" y="${f1(py)}" width="${w}" height="${h}" rx="1" transform="rotate(${Math.round(angle)} ${f1(px)} ${f1(py)})" fill="${color}"/>`;

/** Marks what flies, which keeps the edge that lets it read on every sky. */
const flying = (inner: string) => `<g data-flying="">${inner}</g>`;
const sky = (holiday: SceneHoliday, x: Stage) =>
  flying(motif.calmHolidayArt(holiday, x.night, x.disc));

// ---- each holiday's place

const snowField = (x: Stage, heights: readonly number[], by = 0.85) =>
  land(x, heights, mix(x.c.snow!, x.c.slateL!, by));
const snowBank = (x: Stage, y: number) => hills(x, y, 7, 3, mix(x.c.snow!, x.c.slate!, 0.32));

function christmasEve(x: Stage) {
  const pines = [
    [30, 520, 0.9],
    [66, 530, 1.2],
    [356, 522, 1.05],
    [322, 532, 0.8],
  ] as const;
  return (
    hills(x, 488, 14, 4, x.c.slateL!) +
    forest(x, 508, x.k("#5E9A84")) +
    each(pines, ([a, b, scale]) => at(a, b, scale, things.pine(x, x.k("#5B9480")))) +
    snowBank(x, 530) +
    // Santa's sleigh crosses only a nearly full moon.
    (x.night && moonLit(x.moonAge ?? FULL) >= 0.75 ? sky("christmas_eve", x) : "") +
    stand(
      x,
      196,
      612,
      1.42,
      96,
      house(x, {
        wall: x.night ? "#EFB08E" : "#E0936F",
        roof: WHITE,
        door: "#B8323C",
        snowy: true,
      }),
    ) +
    (x.night ? "" : L("M250 418C240 402 262 392 250 374C242 360 258 350 254 342", WHITE, 7, 0.8)) +
    snowField(x, [606, 602, 606, 602, 602]) +
    P(
      `M172 610H222C236 650 270 700 300 860V${DEEP}H120V860C140 720 168 660 172 610Z`,
      mix(x.c.snow!, x.c.slate!, 0.9),
    ) +
    stand(x, 70, 668, 0.72, 40, trimmedTree(x)) +
    stand(x, 322, 664, 0.95, 26, things.snowman(x)) +
    turn(150, 642, 0.75, -10, motif.candyCane(WHITE, RED)) +
    turn(246, 642, 0.75, 10, motif.candyCane(WHITE, RED)) +
    gifts(x, [
      [112, 682, 0.6, "#3E9A68", "#FFE08A"],
      [134, 690, 0.46, "#D9535A", WHITE],
    ]) +
    snowfall(x)
  );
}

function christmas(x: Stage) {
  return (
    hills(x, 486, 12, 4, x.c.slateL!) +
    forest(x, 506, x.k(x.night ? "#5E9A84" : "#8DBCA9")) +
    snowBank(x, 532) +
    at(
      62,
      596,
      0.82,
      house(x, {
        wall: x.night ? "#F7B0AE" : "#D9777A",
        roof: WHITE,
        door: "#2F7656",
        snowy: true,
      }),
    ) +
    at(334, 594, 0.86, house(x, { wall: "#8FB3D9", roof: WHITE, door: "#B8323C", snowy: true })) +
    sky("christmas", x) +
    snowField(x, [592, 589, 588, 589, 592]) +
    (x.lit ? E(195, 662, 150, 26, "#FFD98A", 0.22) : "") +
    stand(x, 195, 664, 1.18, 84, trimmedTree(x)) +
    gifts(x, [
      [120, 680, 0.86, "#D9535A", "#FFE9A8"],
      [158, 690, 0.66, "#4C7FD0", WHITE],
      [236, 690, 0.7, "#3E9A68", "#FFE08A"],
      [272, 680, 0.92, "#F2BE55", RED],
    ]) +
    stand(x, 330, 680, 0.74, 22, things.snowman(x)) +
    stand(x, 56, 680, 0.95, 14, lampPost(x, RED)) +
    snowfall(x)
  );
}

function clockTower(x: Stage) {
  const [stone, trim, slate] = [
    x.k(x.night ? "#F6E3BE" : "#D9B98A"),
    x.k(x.night ? "#C79C66" : "#B8905E"),
    x.k("#4A5A8C"),
  ];
  return (
    SUP(R(-22, -150, 44, 150, 0, stone) + R(-28, -186, 56, 40, 2, trim)) +
    P("M-30-186L0-236L30-186Z", slate) +
    L("M0-236V-250", slate, 3) +
    (x.lit ? O(0, -166, 34, "#FFE9A8", 0.25) : "") +
    O(0, -166, 17, x.k(GOLD)) +
    O(0, -166, 14.5, "#FFF9EA") +
    // A minute to midnight.
    L("M0-166V-177M0-166L-2-174", "#2A2440", 2.4) +
    each([-128, -100, -72], (y) => R(-8, y, 16, 17, 7, lampOf(x)))
  );
}

/** Two rows of city blocks, the near one with its windows lit after dark. */
function city(x: Stage) {
  const back = row(x, 45, -14, (px, i) => {
    const h = 66 + rand(210 + i)() * 70;
    return R(px, f1(560 - h), 42, f1(h + 20), 0, x.k(x.night ? "#A9B7D8" : "#8D9EC8"));
  });
  const front = row(x, 56, -8, (px, i) => {
    const random = rand(410 + i);
    // Low in the middle, where the clock tower stands clear.
    const h = (px > 110 && px < 240 ? 30 : 64) + random() * 42;
    const wall = x.night
      ? pick(["#3A4680", "#46528E", "#323D74"], i)
      : pick(["#6C80B0", "#7A8DBC", "#6277A8"], i);
    let block = R(px, f1(584 - h), 52, f1(h + 20), 1, wall);
    for (let a = px + 7; a < px + 44; a += 12)
      for (let b = 584 - h + 9; b < 570; b += 15)
        block += R(
          a,
          f1(b),
          6,
          8,
          1,
          random() < (x.lit ? 0.62 : 0.3) ? "#FFDF94" : mix(wall, "#101A40", 0.2),
        );
    return block;
  });
  // Nothing of the sky shows between the blocks at street level.
  return [
    back + R(x.from, 566, x.to - x.from, 30, 0, x.k(x.night ? "#A9B7D8" : "#8D9EC8")),
    front,
  ] as const;
}

function newYearsEve(x: Stage) {
  const [back, front] = city(x);
  const party = strew(x, 22, 44, (px, random) => {
    const y = 350 + random() * 150;
    const scrap = paper(px, y, 9, 5, random() * 180, pick(PARTY, Math.floor(random() * 5)));
    return behindWords(px, y) ? "" : scrap;
  });
  const fallen = strew(x, 40, 21, (px, random) =>
    paper(px, 640 + random() * 56, 8, 4, random() * 180, pick(PARTY, Math.floor(random() * 5))),
  );
  return (
    back +
    (x.night ? sky("new_years_eve", x) : party) +
    front +
    at(195, 590, 1, clockTower(x)) +
    snowField(x, [584, 581, 581, 581, 584]) +
    bulbs(x, [20, 520], [195, 548], 16, 10, ["#FFD98A"]) +
    bulbs(x, [195, 548], [370, 520], 16, 10, ["#FFD98A"]) +
    stand(x, 20, 612, 0.95, 14, lampPost(x)) +
    stand(x, 370, 612, 0.95, 14, lampPost(x)) +
    numerals(x) +
    fallen +
    partyBalloons(x)
  );
}

function newYearsDay(x: Stage) {
  const rock = far(x, 520, x.k("#8E9CCB"));
  const peak = (px: number, w: number, h: number) =>
    P(`M${px - w} 560L${px} ${560 - h}L${px + w} 560Z`, rock) +
    P(
      `M${px} ${560 - h}L${f1(px + w * 0.36)} ${f1(560 - h * 0.64)}L${f1(px + w * 0.14)} ${f1(560 - h * 0.7)}L${px} ${f1(560 - h * 0.58)}L${f1(px - w * 0.16)} ${f1(560 - h * 0.72)}L${f1(px - w * 0.36)} ${f1(560 - h * 0.64)}Z`,
      snowOf(x),
    );
  const range = row(
    x,
    390,
    0,
    (px) => peak(px + 70, 120, 120) + peak(px + 330, 130, 140) + peak(px + 200, 110, 84),
  );
  return (
    range +
    forest(x, 560, x.k("#5E8F92")) +
    `<g transform="translate(${x.night ? 0 : -24} ${x.night ? 0 : -16})">${sky("new_years_day", x)}</g>` +
    hills(x, 578, 6, 3, mix(x.c.snow!, x.c.slate!, 0.2)) +
    at(62, 606, 0.8, things.cabin({ ...x, c: { ...x.c, ink: snowOf(x) } })) +
    at(82, 550, 0.7, things.smoke(x)) +
    at(330, 606, 0.9, things.pine(x, x.k("#5B9480"))) +
    at(362, 612, 1.15, things.pine(x, x.k("#4F8B77"))) +
    snowField(x, [607, 602, 600, 602, 607]) +
    numerals(x) +
    partyBalloons(x) +
    snowfall(x)
  );
}

function valentines(x: Stage) {
  const string = x.night ? "#C9D2EE" : "#5A3048";
  const grove = [
    [40, 548, 0.42],
    [356, 546, 0.46],
    [92, 540, 0.3],
  ] as const;
  return (
    hills(x, 490, 16, 4, x.k("#EBC9DA")) +
    hills(x, 530, 10, 3, x.k("#F3D9E2")) +
    each(grove, ([a, b, scale]) => at(a, b, scale, heartTree(x, "#EFA0B8", "#F7C6D4"))) +
    hills(x, 572, 6, 3, x.k("#F8E6EA")) +
    hills(x, 640, 6, 3, x.k("#F0D3DC")) +
    stand(x, 150, 634, 1.1, 60, heartTree(x, "#E0567E", "#F58FAB")) +
    L(
      "M300 620C296 560 304 520 300 470M300 620C310 560 326 540 330 500M300 620C290 566 274 550 270 512",
      string,
      1.5,
    ) +
    at(300, 428, 1.6, motif.heart(x.k("#E0406E"))) +
    at(332, 466, 1.2, motif.heart(x.k("#F58FAB"))) +
    at(268, 480, 1.1, motif.heart(x.k("#F9B7C8"))) +
    stand(x, 276, 664, 1.2, 62, bench(x)) +
    motif.lovebirds(
      276,
      599,
      0.95,
      {
        body: x.k(CREAM),
        wing: x.k("#E0406E"),
        beak: x.k("#F0A030"),
        eye: "#3A1426",
        feet: x.k("#F0A030"),
      },
      [x.k("#F58FAB"), x.k("#E0406E")],
      string,
    ) +
    stand(x, 58, 676, 1, 18, mailbox(x)) +
    strew(x, 5, 8, (px, random) =>
      at(px, 676 + random() * 14, 0.4 + random() * 0.12, motif.heart(x.k("#E0567E"))),
    )
  );
}

function stPatricks(x: Stage) {
  const clover = strew(x, 26, 5, (px, random) => {
    const y = 640 + random() * 52;
    const scale = 0.34 + random() * 0.26;
    return Math.abs(px - 130) > 62 || y > 680
      ? at(px, y, scale, motif.shamrock(x.k("#3F9A5C")))
      : "";
  });
  const pot = x.night ? "#20264A" : "#3A3F52";
  return (
    hills(x, 486, 20, 4, x.k("#A9D3A0")) +
    hills(x, 520, 14, 3, x.k("#7AB67D")) +
    (x.night ? "" : cloud(x, 30, 360, 0.8, 0.8, "") + cloud(x, 190, 410, 0.6, 0.8, "")) +
    hills(x, 566, 8, 3, x.k("#74B57C")) +
    stand(x, 288, 602, 1.06, 70, house(x, { wall: "#FBF6EA", roof: "#D9B36A", door: "#2F8A4E" })) +
    land(x, [608, 602, 599, 602, 608], x.k("#8FCB8E")) +
    clover +
    stand(
      x,
      128,
      676,
      1.62,
      40,
      at(
        0,
        -31,
        1,
        motif.leprechaun(
          x.k("#2F9A56"),
          "#F2CBA6",
          x.k("#D9601E"),
          "#1E2A22",
          x.k(GOLD),
          "#1E2A22",
        ),
      ),
    ) +
    stand(x, 226, 686, 1.15, 34, at(0, -19, 1, motif.potOfGold(pot, "#FFCB45", pot))) +
    stand(x, 326, 684, 0.92, 30, at(0, -50, 1, motif.harp(x.k("#E3A93A"), x.k("#FFF3D0"))))
  );
}

function spring(x: Stage) {
  const blooms = ["#F07A9A", "#F9C74F", "#F4A3C0", "#E8604C", "#B58BE0"] as const;
  return (
    hills(x, 492, 18, 4, x.k("#C3DDB4")) +
    hills(x, 536, 10, 3, x.k("#A7D09C")) +
    at(60, 566, 0.7, crown(x, ["#F7BDD0", "#F3A6C0"])) +
    at(196, 556, 0.55, crown(x, ["#FBD3DF", "#F3A6C0"])) +
    stand(x, 308, 604, 1.5, 60, crown(x, ["#F7BDD0", "#F3A6C0", "#FBD3DF"])) +
    sky("spring", x) +
    hills(x, 602, 6, 3, x.k("#93C58E")) +
    row(x, 30, 14, (px, i) => tulip(x, px, 628 + (i & 1) * 8, 0.72, pick(blooms, i))) +
    row(x, 34, 26, (px, i) => tulip(x, px, 688 + (i & 1) * 8, 1.12, pick(blooms, i + 2))) +
    (x.night
      ? ""
      : flying(
          at(120, 520, 1.15, motif.butterfly("#F6B23C", "#5A3A20")) +
            at(222, 470, 0.8, motif.butterfly("#7FB4EE", "#2C3A60")),
        ))
  );
}

function easter(x: Stage) {
  const paints = [
    ["#FFE28A", "#D0558E", "#3E8FC0"],
    ["#A9DBF7", "#7A52C0", WHITE],
    ["#F7B4CC", WHITE, "#7A52C0"],
    ["#BFE6B4", "#E8803C", WHITE],
    ["#CDB8F0", "#FFE28A", "#D0558E"],
  ] as const;
  const painted = (index: number) => {
    const [base, band, dots] = pick(paints, index);
    return motif.egg(x.k(base), x.k(band), x.k(dots));
  };
  const egg = (px: number, py: number, scale: number, angle: number, index: number) =>
    shade(x, px, py, 18 * scale) + turn(px, py - 25 * scale, scale, angle, painted(index));
  return (
    hills(x, 494, 16, 4, x.k("#C3DDB4")) +
    hills(x, 534, 8, 3, x.k("#A7D09C")) +
    at(66, 582, 1.15, crown(x, ["#F7BDD0", "#FBD3DF", "#F3A6C0"])) +
    at(340, 574, 0.85, crown(x, ["#FBD3DF", "#F7BDD0"])) +
    sky("easter", x) +
    pickets(x, x.from, x.to, 602, 38) +
    hills(x, 602, 5, 3, x.k("#93C58E")) +
    stand(
      x,
      216,
      676,
      1.95,
      46,
      at(0, -25.6, 1, motif.bunny(x.night ? "#D5DDF2" : "#FFFDF8", x.k("#F0A0BE"), "#3A2450")),
    ) +
    shade(x, 92, 690, 56) +
    turn(74, 634, 1.15, -12, painted(0)) +
    turn(108, 632, 1.15, 10, painted(1)) +
    at(92, 662, 1.55, motif.basket(x.k("#D9A66E"), x.k("#8F5F34"))) +
    egg(292, 684, 1.1, 10, 2) +
    egg(334, 694, 0.95, -12, 3) +
    egg(24, 640, 0.7, 14, 4) +
    egg(300, 630, 0.62, -10, 0) +
    egg(158, 698, 0.7, 18, 4) +
    tulip(x, 362, 672, 0.85, "#F07A9A") +
    tulip(x, 376, 680, 0.7, "#F9C74F") +
    tulip(x, 262, 646, 0.6, "#F9C74F") +
    (x.night
      ? ""
      : stand(x, 156, 650, 0.8, 12, at(0, -12, 1, motif.chick("#FFD04A", "#F08A2A", "#3A2450"))))
  );
}

function summer(x: Stage) {
  const fireflies = [
    [110, 520],
    [250, 480],
    [60, 470],
    [300, 560],
    [214, 540],
  ] as const;
  return (
    R(x.from, 500, x.to - x.from, 400, 0, x.c.sea!) +
    water(x, 536, 4, 4, x.c.seaD!) +
    (x.night ? "" : at(212, 528, 0.85, things.boat(x))) +
    water(x, 574, 5, 3, x.c.sea!) +
    water(x, 600, 7, 3, x.k(WHITE)) +
    water(x, 608, 7, 3, x.k("#F4DDB0")) +
    at(326, 612, 1.7, mirror(things.palm(x))) +
    (x.night
      ? E(180, 676, 130, 24, "#FFC36B", 0.25) +
        light(180, 650, 90, "#FFB84A", 0.3) +
        at(180, 660, 1.55, motif.campfire(x.k("#C99A78"), "#FFB23E", "#FFF0B0")) +
        stand(x, 64, 684, 0.9, 40, things.tent(x)) +
        each(fireflies, ([a, b]) => light(a, b, 9, "#FFE58A", 0.5) + O(a, b, 2.2, "#FFE58A"))
      : shade(x, 120, 670, 60) +
        at(104, 668, 1.55, things.umbrella(x)) +
        shade(x, 252, 696, 26) +
        at(252, 674, 1.05, motif.beachBall("#FFFDF6", "#F07A5E", "#4FA8E0")) +
        stand(x, 338, 684, 1.1, 40, things.cart(x))) +
    E(40, 696, 8, 4, x.k("#F0B7A0")) +
    E(212, 696, 7, 3.5, x.k(WHITE))
  );
}

function fourthOfJuly(x: Stage) {
  const [red, white, blue] = [x.k(RED), x.k("#FFFDF8"), x.k("#2F55A8")];
  const flag = (pole: number) => motif.flag(white, red, blue, x.k(WHITE), x.k("#C9A27A"), pole);
  const bunting =
    P("M-28 0A28 28 0 0 0 28 0Z", red) +
    P("M-19 0A19 19 0 0 0 19 0Z", white) +
    P("M-10 0A10 10 0 0 0 10 0Z", blue);
  const [gateFrom, gateTo] = [120, 232];
  return (
    hills(x, 496, 14, 4, x.k("#94C28C")) +
    at(40, 548, 1.1, things.tree(x)) +
    at(360, 546, 1.2, things.tree(x)) +
    `<g transform="translate(0 ${x.night ? 0 : -14})">${sky("independence_day", x)}</g>` +
    hills(x, 556, 6, 3, x.k("#A2CE98")) +
    stand(x, 176, 622, 1.45, 100, house(x, { wall: "#FBF7EE", roof: "#5A78B0", door: "#C8323A" })) +
    each([108, 144, 208, 244], (px) => at(px, 518, 0.62, bunting)) +
    turn(262, 556, 0.9, 28, flag(34)) +
    hills(x, 620, 4, 3, x.k("#93C58E")) +
    pickets(x, x.from, gateFrom, 662, 36) +
    pickets(x, gateTo, x.to, 662, 36) +
    row(x, 32, 14, (px) =>
      px > gateFrom - 10 && px < gateTo + 16 ? "" : at(px, 640, 0.5, bunting),
    ) +
    stand(
      x,
      322,
      694,
      0.98,
      34,
      at(0, -30.6, 1, motif.grill(red, x.k("#4A5270"), x.night ? "#8FA0CC" : WHITE)),
    ) +
    each(
      [
        [20, 690],
        [62, 700],
        [104, 692],
        [230, 698],
        [268, 690],
      ] as const,
      ([a, b]) => at(a, b - 40, 0.5, flag(76)),
    )
  );
}

function laborDay(x: Stage) {
  const wood = x.k("#9C6440");
  const table =
    SUP(P("M-84-44H84L78-34H-78Z", wood)) +
    L("M-54-36L-70 0M54-36L70 0", x.k("#8F5F3E"), 7) +
    R(-96, -22, 192, 7, 2, wood) +
    P(
      "M-60-46H60L64-30L52-24L40-30L28-24L16-30L4-24L-8-30L-20-24L-32-30L-44-24L-56-30L-64-30Z",
      x.k("#E0555A"),
    ) +
    each([-44, -20, 4, 28], (px) => R(px, -44, 12, 10, 0, x.k("#FFFDF6"), 0.9));
  return (
    hills(x, 494, 16, 4, x.k("#C7DDAE")) +
    land(x, [536, 530, 529, 530, 536], x.c.sea!) +
    hills(x, 582, 5, 3, x.k("#A7D09C")) +
    sky("labor_day", x) +
    stand(x, 52, 622, 2, 50, things.tree(x)) +
    stand(x, 350, 618, 1.9, 50, things.tree(x)) +
    hills(x, 632, 4, 3, x.k("#93C58E")) +
    bulbs(x, [56, 520], [344, 520], 20, 13, ["#FFD98A", "#FFC46B"]) +
    stand(x, 176, 690, 1.12, 92, table) +
    at(136, 640, 0.66, things.mug({ ...x, cloud: "none" }, x.k("#4C8FD0"))) +
    R(166, 618, 26, 22, 4, x.k("#FFFDF6")) +
    E(179, 618, 17, 8, x.k("#3F9A5C")) +
    at(
      222,
      640,
      0.5,
      motif.pie(
        x.k("#E8C08A"),
        x.k("#C98F50"),
        x.k("#D9603A"),
        x.k("#E88A5A"),
        x.k(CREAM),
        x.k(CREAM),
      ),
    ) +
    (x.lit ? light(320, 650, 40, "#FF9A3C", 0.35) : "") +
    stand(
      x,
      320,
      694,
      1.4,
      40,
      at(0, -31, 1, motif.grill(x.k("#C8433F"), x.k("#4A5270"), x.night ? "#8FA0CC" : WHITE)),
    ) +
    stand(
      x,
      48,
      694,
      0.72,
      34,
      at(0, -22, 1, motif.toolbox(x.k("#E8803C"), x.k("#7A2E14"))) +
        at(0, -55.5, 0.92, motif.hardHat(x.k(GOLD), x.k("#B8861E"))),
    )
  );
}

function fall(x: Stage) {
  const leaf = ["#E07A3A", "#F0A640", "#C9502E", "#E8904A"] as const;
  const fallen = strew(x, 34, 9, (px, random, i) =>
    turn(
      px,
      620 + random() * 72,
      0.36 + random() * 0.24,
      random() * 360,
      (i % 3 ? motif.maple : motif.oak)(x.k(pick(leaf, i)), x.k("#8E3414")),
    ),
  );
  return (
    hills(x, 490, 18, 4, x.k("#E3C58E")) +
    row(x, 74, 20, (px, i) =>
      at(px, 548, 0.6 + (i & 1) * 0.12, crown(x, [pick(leaf, i), pick(leaf, i + 1)])),
    ) +
    hills(x, 552, 8, 3, x.k("#D3BC74")) +
    sky("fall", x) +
    stand(x, 56, 640, 1.6, 60, crown(x, ["#C9502E", "#E07A3A", "#D9662E"])) +
    stand(x, 330, 634, 1.85, 66, crown(x, ["#F0A640", "#F6BE58", "#E8904A"])) +
    land(x, [629, 624, 622, 624, 629], x.k("#C9B468")) +
    P(
      `M168 626H222C226 660 270 710 300 860V${DEEP}H90V860C110 730 164 668 168 626Z`,
      x.k("#E8D3A4"),
    ) +
    fallen +
    stand(x, 196, 672, 1.05, 50, bench(x)) +
    pumpkin(x, 102, 692, 1.05) +
    pumpkin(x, 140, 698, 0.72, "#F4B25E") +
    pumpkin(x, 312, 696, 0.9, "#E8803C") +
    (x.night ? "" : stand(x, 264, 698, 0.62, 12, things.squirrel(x)))
  );
}

function manor(x: Stage) {
  const [wall, roof] = x.night ? ["#A99CE0", "#1B1838"] : ["#54478A", "#2C2450"];
  const glow = "#FFC94A";
  const window = (a: number, b: number) =>
    P(
      `M${a - 9} ${b}V${b - 20}C${a - 9} ${b - 32} ${a + 9} ${b - 32} ${a + 9} ${b - 20}V${b}Z`,
      glow,
    ) + L(`M${a} ${b}V${b - 28}M${a - 9} ${b - 14}H${a + 9}`, roof!, 2.2);
  return (
    SUP(
      R(-58, -86, 116, 86, 0, wall!) +
        R(-86, -132, 46, 132, 0, wall!) +
        R(38, -112, 42, 112, 0, wall!),
    ) +
    P("M-94-130L-63-190L-32-130Z", roof!) +
    P("M30-110L59-162L88-110Z", roof!) +
    P("M-46-84L0-126L46-84Z", roof!) +
    R(14, -140, 11, 34, 0, roof!) +
    (x.night ? O(-63, -90, 34, glow, 0.18) + O(0, -50, 40, glow, 0.15) : "") +
    each(
      [
        [-63, -88],
        [-63, -36],
        [59, -68],
        [59, -22],
        [-26, -42],
        [26, -42],
      ] as const,
      ([a, b]) => window(a, b),
    ) +
    P("M-12 0V-28C-12-42 12-42 12-28V0Z", roof!) +
    O(7, -14, 1.8, glow) +
    O(0, -94, 7, glow)
  );
}

function halloween(x: Stage) {
  const bark = x.night ? "#15122C" : "#4A3B4E";
  const bareTree = L(
    "M0 0C-4-40 6-70-2-110M-1-56C-20-70-30-90-28-112M-24-86C-34-88-42-96-46-106M1-70C18-80 30-96 34-120M22-92C34-92 42-98 48-108M-1-104C-8-116-6-126-12-138",
    bark,
    7,
  );
  const stone = P("M-12 0V-22C-12-38 12-38 12-22V0Z", x.night ? "#6E7AA8" : "#A9AEBE");
  return (
    hills(x, 506, 14, 4, x.k("#B9A7C9")) +
    hills(x, 548, 10, 3, x.k("#A08E68")) +
    land(x, [632, 606, 590, 604, 628], x.k("#B29A5E")) +
    stand(x, 206, 594, 0.94, 100, manor(x)) +
    `<g transform="translate(-30 ${x.night ? -14 : -12})">${sky("halloween", x)}</g>` +
    stand(x, 44, 626, 1.35, 16, bareTree) +
    stand(x, 352, 622, 1.25, 16, mirror(bareTree)) +
    P(
      `M182 592H210C206 620 262 640 240 670C226 700 250 760 270 860V${DEEP}H90V860C110 760 170 720 178 682C186 650 172 630 182 592Z`,
      x.k("#DCC79A"),
    ) +
    stand(x, 306, 650, 1, 14, stone) +
    stand(x, 340, 662, 1, 14, stone) +
    lantern(x, 92, 676, 1.5) +
    lantern(x, 148, 690, 0.95) +
    lantern(x, 302, 694, 1.25) +
    pumpkin(x, 44, 692, 0.85) +
    pumpkin(x, 352, 696, 0.7) +
    (x.night
      ? at(282, 600, 1.35, motif.ghost("#EEF0FF", "#2A1440")) +
        at(92, 566, 0.95, motif.ghost("#DDE0FA", "#2A1440"))
      : stand(
          x,
          250,
          664,
          0.95,
          18,
          at(0, -15, 1, motif.candyPail("#F08C3A", "#4A2008", "#7A4A20")),
        ))
  );
}

function thanksgiving(x: Stage) {
  const bale =
    SUP(R(-34, -34, 68, 34, 5, x.k("#F7DC94"))) +
    L("M-14-34V0M14-34V0", x.k("#B8842E"), 3) +
    L("M-30-24H-20M-6-12H6M20-22H29", x.k("#C99A40"), 2);
  const corn =
    L("M-10 0C-6-30-10-60-18-82M0 0V-90M10 0C6-30 10-60 18-82", x.k("#D9B45E"), 5) +
    P(
      "M0-60C-20-66-26-50-32-40C-18-48-8-48 0-44C8-48 18-48 32-40C26-50 20-66 0-60Z",
      x.k("#C99A40"),
    ) +
    R(-14, -36, 28, 8, 3, x.k("#B0502E"));
  const furrows = Array.from(
    { length: 9 },
    (_, i) => `M${195 + (i - 4) * 16} 556L${195 + (i - 4) * 62} 640`,
  ).join("");
  return (
    hills(x, 492, 16, 4, x.k("#DDBF8A")) +
    hills(x, 538, 8, 3, x.k("#DDB763")) +
    L(furrows, x.k("#C9A650"), 4) +
    at(24, 560, 0.72, crown(x, ["#C9502E", "#E8904A"])) +
    at(366, 556, 0.8, crown(x, ["#E07A3A", "#F0A640"])) +
    sky("thanksgiving", x) +
    stand(
      x,
      276,
      606,
      1.95,
      90,
      things.barn({
        ...x,
        ice: false,
        c: { ...x.c, berry: x.k("#B8433C"), ink: x.k("#6A4440") },
      }),
    ) +
    land(x, [610, 604, 603, 604, 610], x.k("#C2B468")) +
    at(58, 650, 1, corn) +
    at(352, 646, 0.95, corn) +
    stand(x, 66, 676, 1.1, 37, bale) +
    stand(x, 330, 680, 1.15, 39, bale) +
    at(330, 642, 0.95, bale) +
    stand(
      x,
      186,
      694,
      1.75,
      56,
      at(
        0,
        -26,
        1,
        motif.turkey(
          [x.k("#F4B740"), x.k("#E8803C"), x.k("#F7DDA8"), x.k("#D9603A")],
          [x.k("#B8402A"), x.k("#8A4A1E"), x.k("#D9701A"), x.k("#7A3A16")],
          x.k("#7A4322"),
          x.k("#F2D2A8"),
          x.k("#7A4322"),
        ),
      ),
    ) +
    pumpkin(x, 104, 698, 1.05) +
    pumpkin(x, 266, 698, 1.1) +
    pumpkin(x, 296, 700, 0.66, "#F4B25E") +
    pumpkin(x, 36, 700, 0.7, "#E8803C")
  );
}

function skater(x: Stage, coat: string, hat: string) {
  return (
    L("M0-26L-10-4M0-26L8-14L16-8", x.k("#3E5180"), 6) +
    L("M-15 0H-4M10-3H22", x.night ? "#C9D2EE" : "#6A7690", 2.4) +
    P("M-8-26C-10-50-6-58 1-58C9-58 10-46 8-26Z", x.k(coat)) +
    L("M0-50L16-42M-2-50L-16-38", x.k(coat), 6) +
    O(2, -66, 8.5, "#E2AE86") +
    P("M-7-68C-7-80 11-80 11-68Z", x.k(hat)) +
    O(2, -79, 3, x.k(WHITE)) +
    L("M-5-58H8", x.k(GOLD), 5)
  );
}

function winter(x: Stage) {
  const pines = [
    [18, 540, 1.25],
    [60, 546, 1],
    [100, 540, 0.8],
    [300, 540, 0.9],
    [336, 548, 1.25],
    [376, 542, 1.1],
  ] as const;
  return (
    hills(x, 496, 18, 4, x.c.slateL!) +
    each(pines, ([a, b, scale]) =>
      at(a, b, scale, things.pine(x, x.k("#5B9480")) + P("M0-74L9-58L0-54L-9-58Z", snowOf(x))),
    ) +
    snowBank(x, 544) +
    at(206, 578, 0.95, things.cabin({ ...x, c: { ...x.c, ink: snowOf(x) } })) +
    sky("winter", x) +
    snowField(x, [570, 567, 566, 567, 570]) +
    E(206, 630, 172, 34, x.k("#98C2E0")) +
    E(206, 632, 160, 29, x.k("#B4D8EE")) +
    L("M96 634Q150 622 210 640M230 620Q290 616 326 634", x.k(WHITE), 2) +
    stand(x, 148, 636, 1.05, 14, skater(x, "#D9535A", "#2F7656")) +
    stand(x, 262, 642, 1.12, 14, mirror(skater(x, "#4C7FD0", RED))) +
    stand(x, 54, 694, 1.2, 38, things.snowman(x)) +
    stand(x, 322, 690, 1.3, 42, things.sled(x)) +
    snowfall(x)
  );
}

type Scene = {
  season: PictureSeason;
  name: string;
  draw: (x: Stage) => string;
  /** Where the sun and the moon stand clear of what flies. */
  sun?: readonly [number, number];
  moon?: readonly [number, number];
  /** A warm place, where no snow falls. */
  warm?: boolean;
};

const SCENES: Readonly<Record<SceneHoliday, Scene>> = {
  christmas_eve: { season: "winter", name: "A cottage on Christmas Eve", draw: christmasEve },
  christmas: { season: "winter", name: "The village tree at Christmas", draw: christmas },
  new_years_eve: {
    season: "winter",
    name: "The clock tower on New Year's Eve",
    draw: newYearsEve,
    moon: [52, 366],
  },
  new_years_day: {
    season: "winter",
    name: "The mountains on New Year's Day",
    draw: newYearsDay,
    sun: [356, 360],
    moon: [40, 366],
  },
  valentines_day: {
    season: "winter",
    name: "A garden of hearts",
    draw: valentines,
    sun: [336, 372],
  },
  st_patricks_day: { season: "spring", name: "A cottage in clover", draw: stPatricks },
  spring: {
    season: "spring",
    name: "An orchard in bloom",
    draw: spring,
    sun: [118, 384],
    moon: [118, 380],
  },
  easter: { season: "spring", name: "An egg hunt", draw: easter, sun: [214, 384] },
  summer: {
    season: "summer",
    name: "A day at the beach",
    draw: summer,
    warm: true,
    sun: [150, 384],
  },
  independence_day: {
    season: "summer",
    name: "A house on the Fourth of July",
    draw: fourthOfJuly,
    sun: [348, 420],
    moon: [52, 366],
  },
  labor_day: { season: "summer", name: "A cookout by the lake", draw: laborDay, sun: [198, 384] },
  fall: {
    season: "fall",
    name: "A park in full color",
    draw: fall,
    sun: [194, 366],
    moon: [194, 366],
  },
  halloween: {
    season: "fall",
    name: "A haunted house",
    draw: halloween,
    sun: [336, 400],
    moon: [340, 416],
  },
  thanksgiving: {
    season: "fall",
    name: "A farm at harvest",
    draw: thanksgiving,
    sun: [336, 384],
    moon: [336, 380],
  },
  winter: {
    season: "winter",
    name: "Skating on the pond",
    draw: winter,
    sun: [206, 384],
    moon: [206, 384],
  },
};

const SUN = { x: 304, y: 384, r: 28 };
const MOON = { x: 318, y: 380, r: 23 };
/** Clear sky over the sun or moon. */
const ABOVE = 12;
/** How far down a low sun stands. */
const LOW_SUN = 24;

let drawnCount = 0;

/**
 * A holiday's scene at an hour, under that night's own moon. `skyFloor` is the
 * highest anything may reach on a page with little open space: the whole scene
 * is drawn smaller to stand under it, so nothing in it is lost behind the
 * words or the foot. `wide` runs its land on past both sides.
 */
export function holidayPicture(
  holiday: SceneHoliday,
  time: PictureTime,
  {
    moonAge = FULL,
    skyFloor,
    wide = false,
    year = new Date().getFullYear(),
  }: { moonAge?: number; skyFloor?: number; wide?: boolean; year?: number } = {},
): DrawnPicture {
  const scene = SCENES[holiday];
  const night = time === "night";
  const size =
    skyFloor == null ? 1 : Math.min(1, Math.max(0.2, (FLOOR - skyFloor) / (FLOOR - SCENE_TOP)));
  // Scaled about the foot's middle, the scene still has to reach both sides.
  const reach = (wide ? WIDTH * 1.5 : WIDTH / 2) / size + 12;
  const place = (px: number, py: number) =>
    [WIDTH / 2 + (px - WIDTH / 2) * size, FLOOR - (FLOOR - py) * size] as const;

  const base = world(scene.season, time, 7, "clear", false);
  const toned = base.k;
  const body = night ? MOON : SUN;
  const [homeX, homeY] = (night ? scene.moon : scene.sun) ?? [body.x, body.y];
  const lower = time === "dawn" || time === "evening" ? LOW_SUN : 0;
  // The moon keeps its size, so it stands a little lower where the scene is drawn small.
  const radius = night ? body.r : body.r * size;
  const [discX, placedY] = place(homeX, homeY + lower);
  const discY = Math.max(placedY, (skyFloor ?? 0) + radius + ABOVE);
  const shows = !night || moonShows(moonAge);
  const top = holidaySky(holiday, time);
  const settle = night ? 0.16 : 0.12;
  const x: Stage = Object.assign(base, {
    moonAge,
    wide,
    // After dark the day's own colors stay richer than moonlight leaves an ordinary place.
    k: night ? (hex: string) => mix(toned(hex), hex, 0.32) : toned,
    r: rand(31),
    cloud: night ? base.cloud : WHITE,
    sunPos: [discX, discY, radius] as [number, number, number],
    low: top[2],
    from: WIDTH / 2 - reach,
    to: WIDTH / 2 + reach,
    year,
    disc: shows
      ? ([
          WIDTH / 2 + (discX - WIDTH / 2) / size,
          FLOOR - (FLOOR - discY) / size,
          radius / size,
        ] as const)
      : null,
  });
  for (const name of ["snow", "slateL", "slate"])
    x.c = { ...x.c, [name]: mix(x.c[name]!, x.low, settle) };

  const id = `h${(drawnCount += 1)}`;
  let stop = 0;
  const air = heavens(x, id).replace(/stop-color="#[0-9A-Fa-f]{6}"/g, (drawn) =>
    stop < 3 ? `stop-color="${top[stop++]}"` : drawn,
  );
  // Past the sides only more stars: there is one sun and one moon.
  const stars = wide && night ? heavens({ ...x, beyond: true }, id) : "";
  const beside = stars
    ? `<g transform="translate(-390 0)">${stars}</g><g transform="translate(390 0)">${stars}</g>`
    : "";
  const drawn = scene.draw(x);
  return {
    svg:
      air +
      beside +
      `<g data-scene="" transform="translate(195 ${FLOOR}) scale(${size.toFixed(4)}) translate(-195 ${-FLOOR})">${drawn}</g>`,
    top,
    name: scene.name,
    of: 1,
    warm: scene.warm === true,
    focus: Math.round(Math.max(SCENE_TOP, skyFloor ?? 0)),
    disc: shows ? [discX, discY, radius] : undefined,
  };
}
