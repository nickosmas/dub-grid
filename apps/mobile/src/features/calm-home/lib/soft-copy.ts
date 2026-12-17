import { paintSmall } from "../art/shape-contrast";
import { liftedFrame } from "./foot";
import { DARK_DIM, DARK_SHADE, SCENE_HEIGHT, SCENE_WIDTH, SHADE_END, type CalmDark } from "./scene";

/** The soft copy's width in pixels: ten points to one, plenty for what is this soft. */
export const SOFT_WIDTH = 39;
/** How soft: the blur's sigma in points on a 390 wide screen (owner, 2026-12-17). */
export const SOFT_BLUR = 24;
/** The picture is painted at twice the copy's size, then halved, so small shapes keep their share. */
const PAINT_SCALE = (SOFT_WIDTH * 2) / SCENE_WIDTH;

export type SoftCopy = { width: number; height: number; color: Float32Array };

/** Where the picture stands on the page, as `CalmBackdrop` lays it out. */
export type SoftPlace = {
  size: { width: number; height: number };
  /** Where the picture ends above the pill; the foot of the screen when not yet measured. */
  bottom: number;
  drop: number;
};

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** The picture as it stands on the page: its wall or sky above it, its last row running on below. */
export function placedCopy(
  markup: string,
  accent: string | null,
  dark: CalmDark | null,
  { size, bottom, drop }: SoftPlace,
): SoftCopy {
  const plain = paintSmall(markup, PAINT_SCALE);
  const art = accent ? paintSmall(accent, PAINT_SCALE, plain.color) : plain;
  const width = SOFT_WIDTH;
  const height = Math.max(1, Math.round((size.height / size.width) * width));
  const color = new Float32Array(width * height * 3);
  const { left, sceneTop, scale } = liftedFrame(size, bottom);
  const point = size.width / width;
  const lastRow = Math.min(bottom, size.height) - 1;
  const deep = dark ? rgb(dark.deep) : null;
  const at = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value)));
  for (let row = 0; row < height; row += 1) {
    const shade = DARK_SHADE * Math.max(0, 1 - (row + 0.5) / height / SHADE_END);
    for (let col = 0; col < width; col += 1) {
      const i = (row * width + col) * 3;
      for (const [dx, dy] of CORNERS) {
        const x = ((col + dx) * point - left) / scale;
        const y = (Math.min((row + dy) * point, lastRow) - sceneTop - drop) / scale;
        const from =
          (at(y * PAINT_SCALE, art.height) * art.width + at(x * PAINT_SCALE, art.width)) * 3;
        for (let k = 0; k < 3; k += 1) color[i + k] += art.color[from + k]! / CORNERS.length;
      }
      if (!deep) continue;
      for (let k = 0; k < 3; k += 1) {
        const dimmed = color[i + k]! * (1 - DARK_DIM);
        color[i + k] = dimmed + (deep[k]! - dimmed) * shade;
      }
    }
  }
  return { width, height, color };
}

const CORNERS = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
] as const;

/** A Gaussian blur, the edge colors carried outward so no side fades. */
function blurred({ width, height, color }: SoftCopy, sigma: number): SoftCopy {
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const pass = (from: Float32Array, isAcross: boolean) => {
    const to = new Float32Array(from.length);
    const last = (isAcross ? width : height) - 1;
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        const place = isAcross ? col : row;
        for (let w = -reach; w <= reach; w += 1) {
          const near = Math.min(last, Math.max(0, place + w));
          const j = (isAcross ? row * width + near : near * width + col) * 3;
          const share = weights[w + reach]! / total;
          for (let k = 0; k < 3; k += 1) to[(row * width + col) * 3 + k]! += from[j + k]! * share;
        }
      }
    }
    return to;
  };
  return { width, height, color: pass(pass(color, true), false) };
}

/** The picture gone soft behind the open week, before any veil. */
export function softCopy(
  markup: string,
  accent: string | null,
  dark: CalmDark | null,
  place: SoftPlace,
): SoftCopy {
  return blurred(placedCopy(markup, accent, dark, place), (SOFT_BLUR * SOFT_WIDTH) / SCENE_WIDTH);
}
