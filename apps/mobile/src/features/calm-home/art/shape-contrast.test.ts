import { describe, expect, it } from "vitest";
import { DARK_DIM, calmDark, deepenMarkup } from "../lib/scene";
import { picture, type PictureKind, type PictureSeason, type PictureTime } from "./scenery";
import { SUPPORT_BAR, lowEdges } from "./shape-contrast";

const KINDS: PictureKind[] = [
  "off",
  "vacation",
  "holiday",
  "pto",
  "sick",
  "bereave",
  "leave",
  "other",
];
const SEASONS: PictureSeason[] = ["spring", "summer", "fall", "winter"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];

/** Each picture a season and hour can deal, once, whichever kinds of day deal it. */
function picturesAt(season: PictureSeason, time: PictureTime) {
  const seen = new Map<string, ReturnType<typeof picture>>();
  for (const kind of KINDS) {
    const { of } = picture(kind, season, time, 0);
    for (let deal = 0; deal < of; deal += 1) {
      const drawn = picture(kind, season, time, deal);
      if (!seen.has(drawn.name)) seen.set(drawn.name, drawn);
    }
  }
  return [...seen.values()];
}

// No shape is ringed (owner, 2026-12-13): a snowman, a wall or a branch
// stands out by its fill alone, so a stroke only ever draws an open line.
// Fill and stroke follow SVG inheritance, so a stroked group of lines with
// fill="none" stays allowed.
function ringedShapes(svg: string): string[] {
  const found: string[] = [];
  const stack: Array<{ fill: string; stroke: string }> = [{ fill: "black", stroke: "none" }];
  for (const [tag, close, name] of svg.matchAll(/<(\/?)([a-zA-Z]+)\b[^>]*>/g)) {
    const top = stack[stack.length - 1];
    if (name === "g") {
      if (close) stack.pop();
      else if (!tag.endsWith("/>")) stack.push(paint(tag, top));
      continue;
    }
    if (close || !/^(path|rect|circle|ellipse|polygon)$/.test(name)) continue;
    const { fill, stroke } = paint(tag, top);
    if (stroke !== "none" && fill !== "none") found.push(tag.slice(0, 100));
  }
  return found;
}

function paint(tag: string, from: { fill: string; stroke: string }) {
  return {
    fill: /\bfill="([^"]*)"/.exec(tag)?.[1] ?? from.fill,
    stroke: /\bstroke="([^"]*)"/.exec(tag)?.[1] ?? from.stroke,
  };
}

describe("calm pictures: no shape has a rim", () => {
  it("strokes only lines, never a filled shape", { timeout: 300_000 }, () => {
    const rimmed = new Set<string>();
    for (const season of SEASONS) {
      for (const time of TIMES) {
        for (const kind of KINDS) {
          const { of } = picture(kind, season, time, 0);
          for (let deal = 0; deal < of; deal += 1) {
            const { svg, name } = picture(kind, season, time, deal);
            for (const shape of ringedShapes(svg)) rimmed.add(`${name}: ${shape}`);
          }
        }
      }
    }
    expect([...rimmed]).toEqual([]);
  });

  it("catches a ringed shape, and lets a group of lines through", () => {
    expect(
      ringedShapes('<circle r="9" fill="#FFFFFF" stroke="#0E1530" stroke-width="1.6"/>'),
    ).toHaveLength(1);
    expect(
      ringedShapes('<g stroke="#000"><rect width="4" height="4" fill="#FFF"/></g>'),
    ).toHaveLength(1);
    expect(
      ringedShapes('<g fill="none" stroke="#000"><circle r="9"/><path d="M0 0L4 4"/></g>'),
    ).toEqual([]);
  });
});

// Nothing floats on nothing (owner, 2026-12-13): a wall under its roof and
// windows, the ground a figure stands on, the branch a bird sits on, each
// stands out from what lies behind it, in both themes. Depth that holds
// nothing up, hills behind hills, keeps its soft look and isn't held to it.
describe("calm pictures: what holds things up stands out", () => {
  for (const season of SEASONS) {
    for (const time of TIMES) {
      it(`at ${season} ${time}`, { timeout: 300_000 }, () => {
        const low: string[] = [];
        for (const drawn of picturesAt(season, time)) {
          if (!/data-(support|stands)/.test(drawn.svg)) continue;
          for (const isDark of [false, true]) {
            const dark = calmDark(isDark, time, drawn.top);
            const svg = `<svg>${deepenMarkup(drawn.svg, drawn.top, dark)}</svg>`;
            const edges = lowEdges(svg, SUPPORT_BAR, {
              // A quarter scale keeps the whole library quick; a seam narrower than that is no edge.
              scale: 0.25,
              overlays: dark ? [{ color: "#000000", opacity: DARK_DIM }] : [],
            }).filter((edge) => edge.support && edge.solid && edge.pixels >= 4);
            for (const edge of edges) {
              low.push(
                `${drawn.name} (${isDark ? "dark" : "light"}): ${edge.ratio}:1, ${edge.shape} on ${edge.behind}`,
              );
            }
          }
        }
        expect(low).toEqual([]);
      });
    }
  }
});

describe("lowEdges", () => {
  const sky = `<rect width="390" height="844" fill="#4A62A3"/>`;

  it("finds a wall that sinks into the sky behind it", () => {
    const svg = `<svg>${sky}<g data-support=""><rect x="100" y="400" width="80" height="300" fill="#4D65A6"/></g><rect x="120" y="420" width="10" height="12" fill="#FFD98A"/></svg>`;
    const [edge] = lowEdges(svg, SUPPORT_BAR, { scale: 0.5 }).filter((e) => e.support);
    expect(edge?.ratio).toBeLessThan(SUPPORT_BAR);
  });

  it("passes a wall that stands out, and never judges what holds nothing up", () => {
    const svg = `<svg>${sky}<g data-support=""><rect x="100" y="400" width="80" height="300" fill="#9AA8D6"/></g><rect x="200" y="400" width="80" height="300" fill="#4D65A6"/></svg>`;
    const edges = lowEdges(svg, SUPPORT_BAR, { scale: 0.5 });
    expect(edges.filter((e) => e.support)).toEqual([]);
    expect(edges.some((e) => !e.support)).toBe(true);
  });

  it("holds the ground a figure stands on to the sky, but not to the land behind", () => {
    const hill = `<rect x="0" y="500" width="390" height="344" fill="#4D65A6"/>`;
    const ground = `<rect x="0" y="560" width="390" height="284" fill="#506AAB"/>`;
    const figure = `<rect data-stands="" x="200" y="600" width="0" height="0"/><rect x="190" y="560" width="20" height="40" fill="#F09C86"/>`;
    const onLand = lowEdges(
      `<svg>${sky.replace("#4A62A3", "#C9DEFB")}${hill}${ground}${figure}</svg>`,
      SUPPORT_BAR,
      {
        scale: 0.5,
      },
    );
    expect(onLand.filter((e) => e.support)).toEqual([]);
    const onSky = lowEdges(`<svg>${sky}${ground}${figure}</svg>`, SUPPORT_BAR, { scale: 0.5 });
    expect(onSky.filter((e) => e.support)).not.toEqual([]);
  });
});
