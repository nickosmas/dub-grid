import type { Headline } from "./headline";
import type { Sun, TimeOfDay } from "./sun";

export type CalmScene = "hills" | "sun" | "sea" | "balloons" | "clouds" | "mist" | "lake" | "peaks";

/** Sun, sea and balloons only beside a headline that says Enjoy. */
export function sceneFor({ headline, reading }: Pick<Headline, "headline" | "reading">): CalmScene {
  if (headline.startsWith("Enjoy")) {
    return reading === "vacation" ? "sea" : reading === "holiday" ? "balloons" : "sun";
  }
  switch (reading) {
    case "sick":
      return "mist";
    case "bereavement":
      return "lake";
    case "leave":
      return "peaks";
    case "plain":
      return "clouds";
    default:
      return "hills";
  }
}

export type ScenePalette = {
  /** The sky from the top down; the words sit on it. */
  sky: readonly [string, string, string];
  hill: readonly [string, string, string];
  sea: readonly [string, string];
  sun: string;
  lit: string;
};

const LIGHT: Record<TimeOfDay, ScenePalette> = {
  dawn: {
    sky: ["#CBD6F3", "#EBDDEB", "#FCEBDD"],
    hill: ["#CDCBE8", "#B5B8DF", "#9BA6D5"],
    sun: "#F4B66E",
    lit: "#FFF6EA",
    sea: ["#C9CCEA", "#AEB7E0"],
  },
  day: {
    sky: ["#CFDFFA", "#E4EDFC", "#F4F6FB"],
    hill: ["#C6D6F1", "#AFC6EA", "#9AB6E1"],
    sun: "#F6C667",
    lit: "#FFFFFF",
    sea: ["#B4D3EE", "#93BBE3"],
  },
  evening: {
    sky: ["#B7C4E8", "#E9D5E2", "#FBDDBE"],
    hill: ["#C0B8DC", "#A2A2D0", "#858FC2"],
    sun: "#EE9A5E",
    lit: "#FFEBD6",
    sea: ["#B5AFDA", "#9098CB"],
  },
  night: {
    sky: ["#16234A", "#2B3F73", "#5069A8"],
    hill: ["#364B84", "#2A3B6C", "#1F2D57"],
    sun: "#E6ECFA",
    lit: "#6075AC",
    sea: ["#304A86", "#253A6E"],
  },
};

const DARK: Record<TimeOfDay, ScenePalette> = {
  dawn: {
    sky: ["#171B36", "#262140", "#392C42"],
    hill: ["#2C2A4B", "#24233F", "#1C1D35"],
    sun: "#E3BE97",
    lit: "#564A66",
    sea: ["#2B2E55", "#222646"],
  },
  day: {
    sky: ["#17233F", "#141E36", "#12192C"],
    hill: ["#1F2D50", "#1A2543", "#151E37"],
    sun: "#F0C878",
    lit: "#34466F",
    sea: ["#1C3358", "#172947"],
  },
  evening: {
    sky: ["#16193A", "#2B2143", "#432B3B"],
    hill: ["#2E2749", "#25213E", "#1C1A32"],
    sun: "#E5A873",
    lit: "#5B4560",
    sea: ["#2B2A50", "#222242"],
  },
  night: {
    sky: ["#0A0F1E", "#111A30", "#1F2B4D"],
    hill: ["#18213E", "#131A32", "#0E1428"],
    sun: "#C9D3EA",
    lit: "#2A3861",
    sea: ["#152444", "#111D38"],
  },
};

/** How far a quiet scene's colors turn gray. */
const QUIET: Partial<Record<CalmScene, number>> = { mist: 0.3, lake: 0.4 };

/** A color part of the way to another, both "#RRGGBB". */
export function mixHex(from: string, to: string, by: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(from, at) * (1 - by) + channel(to, at) * by)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function scenePalette(scene: CalmScene, time: TimeOfDay, isDark: boolean): ScenePalette {
  const base = (isDark ? DARK : LIGHT)[time];
  const quiet = QUIET[scene];
  if (!quiet) return base;
  const isDim = isDark || time === "night";
  const gray = isDark ? "#191E2B" : time === "night" ? "#2A3145" : "#D3D7DF";
  const ground = (hex: string) => mixHex(hex, gray, quiet);
  const sky = (hex: string) => mixHex(hex, isDim ? gray : "#E6E8ED", quiet * 0.8);
  return {
    ...base,
    sky: [sky(base.sky[0]), sky(base.sky[1]), sky(base.sky[2])],
    hill: [ground(base.hill[0]), ground(base.hill[1]), ground(base.hill[2])],
    sea: [ground(base.sea[0]), ground(base.sea[1])],
  };
}

/** The words over a scene: light over a dark sky, dark over a pale one. */
export function sceneInk(time: TimeOfDay, isDark: boolean) {
  if (isDark) return { isLight: true, primary: "#EEF2FC", secondary: "#B4C0DD" };
  if (time === "night") return { isLight: true, primary: "#EEF2FC", secondary: "#C3CEE8" };
  // The evening sky is the deepest pale one, so its second line is a step darker.
  return {
    isLight: false,
    primary: "#18213A",
    secondary: time === "evening" ? "#3D4966" : "#4A5674",
  };
}

/** Text and glyphs on the white pills, whatever the sky. */
export const CALM_PILL = {
  fill: "rgba(255, 255, 255, 0.94)",
  primary: "#18213A",
  secondary: "#4A5674",
} as const;

export const SCENE_WIDTH = 390;
export const SCENE_HEIGHT = 844;

const SUN_TOP = 72;

/**
 * Where the sun stands in a scene 390 by 844. It rises on the right, in the
 * east, and sets on the left; it keeps low through the early morning and
 * reaches the top at noon, higher in summer. The sea is drawn mirrored, so
 * the sun's place in it is too.
 */
export function sunPosition(scene: CalmScene, sun: Sun): { x: number; y: number; radius: number } {
  const x = scene === "sea" ? 46 + 298 * sun.bearing : 344 - 298 * sun.bearing;
  const horizon = scene === "sea" ? 620 : 612 + x * 0.1;
  const fromNoon = Math.hypot(2 * sun.dayProgress - 1, 0.1);
  const climb = Math.max(0, 1 - (fromNoon - 0.1) / (Math.hypot(1, 0.1) - 0.1)) ** 1.6;
  const y =
    sun.elevation > 0
      ? Math.max(SUN_TOP, horizon - (440 + 1.9 * sun.noonElevation) * climb)
      : horizon - 5 * sun.elevation;
  const radius = 28 + 7 * Math.max(0, 1 - Math.abs(sun.elevation) / 15);
  return { x: Math.round(x), y: Math.round(y), radius: Math.round(radius) };
}

/** How solid the sun is: whole in the open sky, softer where it climbs behind the words. */
export function sunOpacity(y: number, isDark: boolean): number {
  return Math.min(1, Math.max(isDark ? 0.24 : 0.55, (y - 340) / 100));
}
