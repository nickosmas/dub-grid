/**
 * A gradient drawn straight from stop to stop changes speed at each one, and the
 * eye reads that corner as a line. These run one curve through the same stops,
 * sampled closely, so every key color stays where it was and no corner shows.
 */

export type SmoothPoint = { readonly at: number; readonly value: readonly number[] };

export type SmoothOptions = {
  /** Leave the first stop slowly too, for a fade that starts over a plain ground. */
  readonly startsFlat?: boolean;
};

export type SmoothStops = {
  readonly colors: readonly [string, string, ...string[]];
  readonly locations: readonly [number, number, ...number[]];
};

/** How many pieces each run between two stops is drawn in. */
const PIECES = 8;

/** Each channel's slope at each stop: never past a neighbor's value, and settling at the end. */
function slopesOf(points: readonly SmoothPoint[], channel: number, startsFlat: boolean): number[] {
  const runs = points.slice(1).map((point, i) => {
    const from = points[i]!;
    const span = point.at - from.at;
    return span > 0 ? (point.value[channel]! - from.value[channel]!) / span : 0;
  });
  return points.map((_, i) => {
    if (i === points.length - 1) return 0;
    if (i === 0) return startsFlat ? 0 : runs[0]!;
    const [before, after] = [runs[i - 1]!, runs[i]!];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
}

/** One monotone curve through the points, sampled. The points themselves are kept exactly. */
export function smoothCurve(
  points: readonly SmoothPoint[],
  { startsFlat = false }: SmoothOptions = {},
): SmoothPoint[] {
  if (points.length < 2) return [...points];
  const slopes = points[0]!.value.map((_, channel) => slopesOf(points, channel, startsFlat));
  return points.flatMap((to, i) => {
    if (i === 0) return [to];
    const from = points[i - 1]!;
    const span = to.at - from.at;
    if (span <= 0 || from.value.every((v, channel) => v === to.value[channel])) return [to];
    const between = Array.from({ length: PIECES - 1 }, (_, step): SmoothPoint => {
      const t = (step + 1) / PIECES;
      return {
        at: from.at + span * t,
        value: from.value.map(
          (v, channel) =>
            (2 * t ** 3 - 3 * t ** 2 + 1) * v +
            (t ** 3 - 2 * t ** 2 + t) * span * slopes[channel]![i - 1]! +
            (-2 * t ** 3 + 3 * t ** 2) * to.value[channel]! +
            (t ** 3 - t ** 2) * span * slopes[channel]![i]!,
        ),
      };
    });
    return [...between, to];
  });
}

/** `#rrggbb`, `rgb()` or `rgba()` as red, green, blue and alpha. */
function channelsOf(color: string): number[] {
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return [...[1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)), 1];
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(color.trim())?.[1]?.split(",").map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) {
    throw new Error(`A smooth gradient can't read the color ${color}`);
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
}

function toColor([r, g, b, alpha]: readonly number[]): string {
  const rgb = [r!, g!, b!].map(Math.round);
  if (alpha! >= 1) return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return `rgba(${rgb.join(",")},${Math.round(alpha! * 1000) / 1000})`;
}

/** The same colors at the same places, with the runs between them drawn as one curve. */
export function smoothGradient(
  colors: readonly string[],
  locations: readonly number[],
  options?: SmoothOptions,
): SmoothStops {
  const points = colors.map((color, i) => ({ at: locations[i]!, value: channelsOf(color) }));
  const curve = smoothCurve(points, options);
  const keyOf = new Map(points.map((point, i) => [point as SmoothPoint, colors[i]!]));
  return {
    colors: curve.map(
      (point) => keyOf.get(point) ?? toColor(point.value),
    ) as unknown as SmoothStops["colors"],
    locations: curve.map(({ at }) => at) as unknown as SmoothStops["locations"],
  };
}
