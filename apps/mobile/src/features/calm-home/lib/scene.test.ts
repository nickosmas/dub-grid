import { lightColorTokens } from "@dubgrid/design-tokens";
import { describe, expect, it } from "vitest";
import { calmGlassColors } from "../../../shared/theme/tokens";
import { WET_DECK, hand, picture, type PictureSeason, type PictureTime } from "../art/scenery";
import {
  calmDark,
  contrast,
  deepenMarkup,
  deepenTop,
  groundUnderOpenWeek,
  groundUnderWords,
  mixHex,
  OPEN_SHADE,
  pictureInk,
  sceneFor,
  seasonOf,
  type CalmScene,
} from "./scene";

/** A token, solid or `rgba(...)`, as it shows over a solid color. */
function over(color: string, under: string): string {
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color);
  if (!rgba) return color;
  const hex = `#${rgba
    .slice(1, 4)
    .map((v) => Number(v).toString(16).padStart(2, "0"))
    .join("")}`;
  return mixHex(under, hex, Number(rgba[4]));
}

const KINDS: CalmScene[] = [
  "vacation",
  "off",
  "holiday",
  "pto",
  "sick",
  "leave",
  "bereave",
  "other",
];
const SEASONS: PictureSeason[] = ["spring", "summer", "fall", "winter"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];
const EVERY = KINDS.flatMap((kind) =>
  SEASONS.flatMap((season) => TIMES.map((time) => ({ kind, season, time }))),
);

describe("sceneFor", () => {
  it("deals playful pictures only beside a headline that says Enjoy", () => {
    expect(sceneFor({ headline: "Enjoy your vacation!", reading: "vacation" })).toBe("vacation");
    expect(sceneFor({ headline: "Enjoy your holiday!", reading: "holiday" })).toBe("holiday");
    expect(sceneFor({ headline: "Enjoy your day off!", reading: "off" })).toBe("off");
    expect(sceneFor({ headline: "You're off today", reading: "plain" })).toBe("pto");
    expect(sceneFor({ headline: "You're off today", reading: "vacation" })).toBe("other");
    expect(sceneFor({ headline: "No shift today", reading: "plain" })).toBe("other");
  });

  it("keeps hard days quiet", () => {
    expect(sceneFor({ headline: "Take the time you need", reading: "bereavement" })).toBe(
      "bereave",
    );
    expect(sceneFor({ headline: "Take care today", reading: "sick" })).toBe("sick");
    expect(sceneFor({ headline: "You're on leave", reading: "leave" })).toBe("leave");
    expect(sceneFor({ headline: "No shift today", reading: "unknown" })).toBe("other");
  });
});

describe("seasonOf", () => {
  it.each([
    ["2026-12-10", "winter"],
    ["2027-02-28", "winter"],
    ["2027-03-01", "spring"],
    ["2027-07-04", "summer"],
    ["2027-11-30", "fall"],
  ])("%s is %s", (date, season) => {
    expect(seasonOf(date)).toBe(season);
  });
});

// Each test walks the whole library, which a loaded pre-push run can take past the default limit.
describe("the pictures", { timeout: 120_000 }, () => {
  it("never snows in summer, nor blooms in winter", () => {
    for (const { kind, time } of EVERY) {
      const count = hand(kind, "summer", time).length;
      for (let deal = 0; deal < count; deal += 1) {
        expect(picture(kind, "summer", time, deal).name).not.toMatch(/snow|sled|ski|skater|hare/);
      }
      const winter = hand(kind, "winter", time).length;
      for (let deal = 0; deal < winter; deal += 1) {
        expect(picture(kind, "winter", time, deal).name).not.toMatch(
          /tulip|sunflower|butterfl|surf|parasol|lamb|firefl/,
        );
      }
    }
  });

  it("gives the weather the place can have: no overcast above the clouds, no snow on a warm place", () => {
    const overcast = Object.values(WET_DECK).flat();
    for (const { kind, season, time } of EVERY) {
      const count = hand(kind, season, time).length;
      for (let deal = 0; deal < count; deal += 1) {
        const { name, svg } = picture(kind, season, time, deal);
        const warmInWinter =
          season === "winter" &&
          /^(The desert|The dunes|The beach|Palm trees|The water's edge)/.test(name);
        if (name.startsWith("The clouds") || warmInWinter) {
          for (const color of overcast) expect(svg, name).not.toContain(color);
        }
      }
    }
  });

  it("puts each thing where it can be: a heron in shallows, a leaf pile under trees", () => {
    for (const { kind, season, time } of EVERY) {
      for (const dealt of hand(kind, season, time)) {
        if (dealt.j === "heron") expect(["pond", "falls"]).toContain(dealt.t);
        if (dealt.j === "leaves") expect(["garden", "orchard", "city"]).toContain(dealt.t);
      }
    }
  });

  it("shows each thing only at an hour it would be out", () => {
    const night = ["skater", "sled", "kite", "picnic", "sheep", "dogwalk", "whale", "heron"];
    const dawn = ["skater", "kite", "picnic", "reader", "cart", "parasol", "butterflies"];
    for (const { kind, season, time } of EVERY) {
      for (const dealt of hand(kind, season, time)) {
        if (time === "night") expect(night).not.toContain(dealt.j);
        if (time === "dawn") expect(dawn).not.toContain(dealt.j);
        if (dealt.j === "pinelights") expect(["village", "cabin", "city"]).toContain(dealt.t);
        if (dealt.j === "kite") expect(["woods", "orchard"]).not.toContain(dealt.t);
      }
    }
  });

  it("melts every glow into the sky: no hard-edged band, a halo that fades to nothing", () => {
    for (const { kind, season, time } of EVERY) {
      const count = hand(kind, season, time).length;
      for (let deal = 0; deal < count; deal += 1) {
        const { svg } = picture(kind, season, time, deal);
        expect(svg).not.toContain("#7FE0C0");
        if (svg.includes("radialGradient"))
          expect(svg).toMatch(/stop-opacity="0"\/><\/radialGradient>/);
      }
    }
  });

  it.each(EVERY)("shows every place once before any twice: $kind, $season, $time", (day) => {
    const places = hand(day.kind, day.season, day.time).flatMap((dealt) =>
      dealt.t ? [dealt.t] : [],
    );
    const distinct = new Set(places).size;
    expect(new Set(places.slice(0, distinct)).size).toBe(distinct);
  });
});

describe("the words over each picture", () => {
  const tops = new Map<string, { top: readonly string[] | string; time: PictureTime }>();
  for (const { kind, season, time } of EVERY) {
    const count = hand(kind, season, time).length;
    for (let deal = 0; deal < count * 2; deal += 1) {
      const { top } = picture(kind, season, time, deal);
      tops.set(JSON.stringify([top, time]), { top, time });
    }
  }

  it.each(
    [...tops.values()].flatMap((entry) => [false, true].map((isDark) => ({ ...entry, isDark }))),
  )("clear AA over $top at $time, dark $isDark", ({ top, time, isDark }) => {
    const dark = calmDark(isDark, time, top);
    const drawn = deepenTop(top, dark);
    const ink = pictureInk(drawn, dark);
    for (const ground of groundUnderWords(drawn, dark)) {
      expect(contrast(ink.primary, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink.secondary, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([...tops.values()])(
    "keep the open week's words clear over $top at $time in the dark theme, the sky still showing",
    ({ top, time }) => {
      const dark = calmDark(true, time, top);
      const drawn = deepenTop(top, dark);
      const ink = pictureInk(drawn, dark);
      const grounds = groundUnderOpenWeek(drawn);
      for (const ground of grounds) {
        expect(contrast(ink.primary, ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink.secondary, ground)).toBeGreaterThanOrEqual(4.5);
      }
      const foot = grounds[grounds.length - 1];
      expect(contrast(foot, "#000000")).toBeGreaterThan(contrast(OPEN_SHADE.color, "#000000"));
      if (time === "day" && typeof top !== "string") {
        const [r, , b] = [1, 3, 5].map((at) => parseInt(foot.slice(at, at + 2), 16));
        expect(b - r).toBeGreaterThan(20);
      }
    },
  );

  // The open week's cards (owner, 2026-12-16, option E): over a deep sky,
  // where the words are light, smoky glass with white words; over a pale one
  // the light theme's card. Each reads to AA and stands out from the sky by
  // its fill or its edge (1.1:1 light, 1.2:1 dark).
  it.each(
    [...tops.values()].flatMap((entry) => [false, true].map((isDark) => ({ ...entry, isDark }))),
  )(
    "keep the open week's cards readable and apart over $top at $time, dark $isDark",
    ({ top, time, isDark }) => {
      const dark = calmDark(isDark, time, top);
      const drawn = deepenTop(top, dark);
      const grounds = isDark ? groundUnderOpenWeek(drawn) : groundUnderWords(drawn, null).slice(4);
      const apart = isDark ? 1.2 : 1.1;
      if (!pictureInk(drawn, dark).isLight) {
        for (const ground of grounds)
          expect(contrast(lightColorTokens.surface, ground)).toBeGreaterThanOrEqual(apart);
        return;
      }
      const glass = (token: keyof typeof calmGlassColors, under: string) =>
        over(calmGlassColors[token], under);
      for (const ground of grounds) {
        const card = glass("surface", ground);
        for (const ink of [
          "textPrimary",
          "textSecondary",
          "textMuted",
          "textSubtle",
          "brandLight",
        ] as const)
          expect(contrast(glass(ink, card), card)).toBeGreaterThanOrEqual(4.5);
        // A day off's dashed outline in Hours is all that marks it.
        expect(contrast(glass("hoursOffEdge", card), card)).toBeGreaterThanOrEqual(3);
        const edge = glass("cardBorder", card);
        expect(Math.max(contrast(card, ground), contrast(edge, ground))).toBeGreaterThanOrEqual(
          apart,
        );
      }
    },
  );

  it("turns light over a night sky and dark over a pale one", () => {
    expect(pictureInk(["#131F45", "#28396E", "#4A62A3"], null).isLight).toBe(true);
    expect(pictureInk(["#C9DEFB", "#DDEBFC", "#F3F7FC"], null).isLight).toBe(false);
  });

  it("writes light in the dark theme, as every dark page does", () => {
    const sky = ["#C9DEFB", "#DDEBFC", "#F3F7FC"];
    const dark = calmDark(true, "day", sky);
    expect(pictureInk(deepenTop(sky, dark), dark).isLight).toBe(true);
    expect(calmDark(false, "day", sky)).toBeNull();
  });

  it("keeps a day a day in the dark theme: a deep blue sky, paler at the horizon, never night", () => {
    const sky = ["#8EC5F0", "#B5DAF5", "#E3F1FA"];
    const day = deepenTop(sky, calmDark(true, "day", sky));
    const nightSky = ["#131F45", "#28396E", "#4A62A3"];
    const night = deepenTop(nightSky, calmDark(true, "night", nightSky));
    const blue = (hex: string) => parseInt(hex.slice(5, 7), 16) - parseInt(hex.slice(1, 3), 16);
    expect(blue(day[0])).toBeGreaterThan(100);
    expect(contrast(day[0], "#000000")).toBeGreaterThan(contrast(night[0], "#000000") * 1.8);
    expect(contrast(day[2], "#000000")).toBeGreaterThan(contrast(day[0], "#000000"));
  });

  it("deepens only the sky, never a figure drawn in the same color", () => {
    const top = ["#D2DEEF", "#E3EAF5", "#F4F6FB"];
    const markup =
      '<linearGradient><stop stop-color="#D2DEEF"/><stop stop-color="#E3EAF5"/><stop stop-color="#F4F6FB"/></linearGradient><path fill="#F4F6FB"/><stop stop-color="#D2DEEF"/>';
    const dark = calmDark(true, "day", top);
    const deep = deepenTop(top, dark);
    const drawn = deepenMarkup(markup, top, dark);
    for (const color of deep) expect(drawn).toContain(`stop-color="${color}"`);
    expect(drawn).toContain('<path fill="#F4F6FB"/><stop stop-color="#D2DEEF"/>');
    expect(
      deepenMarkup(
        '<rect fill="#FBEFD9"/><rect fill="#FBEFD9"/>',
        "#FBEFD9",
        calmDark(true, "day", "#FBEFD9"),
      ),
    ).toMatch(/^<rect fill="#(?!FBEFD9)[0-9a-f]{6}"\/><rect fill="#FBEFD9"\/>$/);
    expect(deepenMarkup(markup, top, null)).toBe(markup);
  });

  it("deepens a wet sky's cloud deck with the sky, so a long sentence never meets a pale band", () => {
    const top = ["#C3CBDB", "#D3D9E4", "#E4E8EF"];
    const deck = `<circle fill="${WET_DECK.day[0]}"/><circle fill="${WET_DECK.day[1]}"/><stop stop-color="${WET_DECK.day[1]}"/>`;
    const dark = calmDark(true, "day", top);
    const drawn = deepenMarkup(deck, top, dark);
    for (const color of WET_DECK.day) expect(drawn).not.toContain(color);
    for (const fill of drawn.match(/#[0-9a-f]{6}/g) ?? []) {
      expect(contrast("#EEF2FC", fill)).toBeGreaterThanOrEqual(4.5);
    }
    expect(deepenMarkup(deck, top, null)).toBe(deck);
  });
});
