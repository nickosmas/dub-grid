import { describe, expect, it } from "vitest";
import { hand, picture, type PictureKind, type PictureSeason, type PictureTime } from "./scenery";

// The calm pictures make sense as nature (owner, 2026-12-14): grazing animals stand
// on grass or snow, the ground is sand only where a beach or a desert is meant, and
// what lives, blooms or flies does so in its own season and at its own hour.

const KINDS: PictureKind[] = [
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

type Dealt = {
  kind: PictureKind;
  season: PictureSeason;
  time: PictureTime;
  deal: number;
  place?: string;
  thing?: string;
};

const DEALT: Dealt[] = KINDS.flatMap((kind) =>
  SEASONS.flatMap((season) =>
    TIMES.flatMap((time) =>
      hand(kind, season, time).map((o, deal) => ({
        kind,
        season,
        time,
        deal,
        place: o.t,
        thing: o.j,
      })),
    ),
  ),
);
const OUTDOORS = DEALT.filter((d) => d.place);

function hsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const spread = max - min;
  if (!spread) return [0, 0, light];
  const sat = spread / (1 - Math.abs(2 * light - 1));
  const hue =
    max === r ? ((g - b) / spread) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  return [(hue * 60 + 360) % 360, sat, light];
}

/** The ground at the front: the last band drawn that runs to the foot of the picture. */
function frontGround(svg: string): string {
  let last = "";
  for (const [, d, fill] of svg.matchAll(/<path d="([^"]*)" fill="(#[0-9A-Fa-f]{6})"/g)) {
    if (/V8[46]0H-?\d+Z$/.test(d)) last = fill;
  }
  return last;
}

const sandy = (hex: string) => {
  const [hue, sat] = hsl(hex);
  return hue >= 18 && hue <= 62 && sat > 0.2;
};
const grassy = (hex: string) => {
  const [hue, sat] = hsl(hex);
  return hue >= 75 && hue <= 170 && sat > 0.15;
};
/** Snow, or any ground under the moon: blue, never tan. */
const bluish = (hex: string) => {
  const [hue] = hsl(hex);
  return hue >= 190 && hue <= 270;
};

const label = (d: Dealt) => `${d.kind} ${d.season} ${d.time}: ${d.place} with ${d.thing}`;
const drawn = (d: Dealt) => picture(d.kind, d.season, d.time, d.deal);

const GRAZERS = new Set(["sheep", "lambs", "doe", "stag", "fox", "rabbit", "hare"]);
const WARM = new Set(["desert", "dunes", "beach", "palms", "shells"]);

describe("the calm pictures' nature", () => {
  it("draws sandy ground only in a warm place meant to have it", () => {
    const wrong = OUTDOORS.filter((d) => {
      const p = drawn(d);
      return sandy(frontGround(p.svg)) && !p.warm;
    }).map(label);
    expect(wrong).toEqual([]);
  });

  it("marks the beach, the dunes, the shore and the desert as warm, and nothing else", () => {
    for (const d of OUTDOORS) {
      expect(drawn(d).warm, label(d)).toBe(WARM.has(d.place ?? ""));
    }
  });

  it("stands grazing animals on grass, or on snow in winter", () => {
    const wrong = OUTDOORS.filter((d) => GRAZERS.has(d.thing ?? ""))
      .filter((d) => {
        const ground = frontGround(drawn(d).svg);
        return d.season === "winter" || d.time === "night" ? !bluish(ground) : !grassy(ground);
      })
      .map(label);
    expect(wrong).toEqual([]);
  });

  it("keeps grass green in spring, summer and fall at every hour of daylight", () => {
    for (const season of ["spring", "summer", "fall"] as const) {
      for (const time of ["dawn", "day", "evening"] as const) {
        const meadows = OUTDOORS.filter(
          (d) => d.season === season && d.time === time && d.place === "meadow",
        );
        expect(meadows.length, `${season} ${time}`).toBeGreaterThan(0);
        for (const d of meadows) expect(grassy(frontGround(drawn(d).svg)), label(d)).toBe(true);
      }
    }
  });

  it("never puts a grazing animal, or geese, in a warm place", () => {
    const wrong = OUTDOORS.filter(
      (d) => (GRAZERS.has(d.thing ?? "") || d.thing === "geese") && d.place === "desert",
    )
      .concat(OUTDOORS.filter((d) => GRAZERS.has(d.thing ?? "") && WARM.has(d.place ?? "")))
      .map(label);
    expect(wrong).toEqual([]);
  });

  const SEASONAL: Record<string, readonly PictureSeason[]> = {
    lambs: ["spring"],
    doe: ["spring", "summer"],
    butterflies: ["spring", "summer"],
    tulips: ["spring"],
    robins: ["spring"],
    fireflies: ["summer"],
    sunflowers: ["summer"],
    lilies: ["summer"],
    turtle: ["summer"],
    parasol: ["summer"],
    lemonade: ["summer"],
    leaves: ["fall"],
    pumpkins: ["fall"],
    patch: ["fall"],
    acorns: ["fall"],
    squirrel: ["fall"],
    geese: ["spring", "fall"],
    snowman: ["winter"],
    sled: ["winter"],
    skier: ["winter"],
    skater: ["winter"],
    hare: ["winter"],
    gifts: ["winter"],
    snowboots: ["winter"],
    feeder: ["winter"],
  };

  it("shows each seasonal thing only in its season", () => {
    const wrong = OUTDOORS.filter(
      (d) => SEASONAL[d.thing ?? ""] && !SEASONAL[d.thing ?? ""].includes(d.season),
    ).map(label);
    expect(wrong).toEqual([]);
  });

  it("keeps daytime outings and things that fly by day out of the night", () => {
    const DAY_ONLY = new Set([
      "butterflies",
      "kite",
      "picnic",
      "balloons",
      "geese",
      "birds",
      "gulls",
      "sheep",
      "lambs",
      "dragonfly",
      "parasol",
      "castle",
      "skier",
      "sled",
      "skater",
      "sail",
    ]);
    const wrong = OUTDOORS.filter((d) => d.time === "night" && DAY_ONLY.has(d.thing ?? "")).map(
      label,
    );
    expect(wrong).toEqual([]);
  });

  it("keeps night creatures and fireflies out of the day", () => {
    const NIGHT_ONLY = new Set(["owl", "fireflies", "fireworks"]);
    const wrong = OUTDOORS.filter((d) => d.time !== "night" && NIGHT_ONLY.has(d.thing ?? "")).map(
      label,
    );
    expect(wrong).toEqual([]);
  });

  it("blooms no flowers and grows no green crowns in winter", () => {
    const BLOOMS = new Set(["tulips", "sunflowers", "lilies", "butterflies", "patch"]);
    const wrong = OUTDOORS.filter(
      (d) => d.season === "winter" && (BLOOMS.has(d.thing ?? "") || d.place === "meadow"),
    ).map(label);
    expect(wrong).toEqual([]);
  });
});

describe("a picture run on past both edges", () => {
  /** What falls in each of the three widths, by its height: mirrored, two would read alike. */
  const falls = (svg: string) => {
    const drop =
      /<circle cx="[^"]*" cy="([^"]*)" r="[^"]*" fill="#(?:E6ECFA|FFFFFF)" opacity="0\.95"\/>/g;
    return svg
      .split('<g clip-path="')
      .slice(1)
      .map((part) => [...part.matchAll(drop)].map((d) => d[1]).join());
  };

  it("lets snow fall its own way on each side", () => {
    let seen = 0;
    for (const time of ["day", "night"] as const) {
      for (const deal of hand("off", "winter", time).keys()) {
        const widths = falls(
          picture("off", "winter", time, deal, false, undefined, undefined, true).svg,
        );
        if (widths.length !== 3 || widths.some((width) => !width)) continue;
        seen += 1;
        expect(new Set(widths).size).toBe(3);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
