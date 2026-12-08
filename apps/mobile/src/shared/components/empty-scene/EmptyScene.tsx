import { memo, type ReactNode } from "react";
import Svg, { Circle, Defs, G, Mask, Path, Rect, Text } from "react-native-svg";
import { useIsDarkMode } from "../../providers/ThemeModeProvider";
import { mobileTypography } from "../../theme/tokens";
import {
  EMPTY_SCENE_WIDTH,
  EMPTY_SCENES,
  getEmptySceneUnits,
  type EmptySceneKind,
  type EmptySceneShape,
} from "./scenes";
import { daySceneShapes, isDayScene, type EmptySceneDay } from "./day-scene";
import { weekSceneShapes, type EmptySceneWeek } from "./week-scene";
import { circleOutline, cornerDash, fitDash, measurePath, rectOutline } from "./outline";

/** Inside a card the scene draws at this share of its page size. */
const CARD_SCALE = 0.6;

/**
 * The drawing is one see-through layer, so it answers whatever is under it:
 * on the page it is the scenes' gray (#C7C7CC light, #48484A dark), on a card
 * a step lighter or darker, and on Home's blue a deeper or paler blue, always
 * the same step from its background. Details are cut through it, not painted.
 * A colored ground, such as Home's blue wash, takes a stronger layer: the same
 * step reads as much less on a mid-tone blue than on the near-white page.
 */
export const EMPTY_SCENE_SHADE = {
  light: { color: "#000000", opacity: 0.18, tintedOpacity: 0.36 },
  dark: { color: "#FFFFFF", opacity: 0.28, tintedOpacity: 0.36 },
} as const;

/**
 * Over the blue at the top of Home's wash a darker layer barely shows, so the
 * drawing turns to a white one there, at the same point as the copy under it.
 * Strong enough to hold on the paler blue just above that point, where a
 * half-strength white faded into the wash (owner, 2026-12-01).
 */
const ON_BLUE_SHADE = { color: "#FFFFFF", opacity: 0.8 } as const;

/**
 * Scales land on twentieths, where 200 by 140 is still whole points in both
 * directions: the drawing keeps its exact proportions, with no fractional
 * offset from centring it in a box of another shape.
 */
export function snapEmptySceneScale(scale: number): number {
  return Math.max(1, Math.floor(scale * 20 + 1e-6)) / 20;
}

/** The drawing's height at full size. */
export function getEmptySceneHeight(kind: EmptySceneKind, size: "page" | "card"): number {
  return getEmptySceneUnits(kind) * (size === "card" ? CARD_SCALE : 1);
}

/** The height the drawing takes on screen at this share of its size. */
export function getShownEmptySceneHeight(
  kind: EmptySceneKind,
  size: "page" | "card",
  fit: number,
): number {
  return Math.round(getEmptySceneUnits(kind) * sceneScale(size, fit));
}

function sceneScale(size: "page" | "card", fit: number): number {
  return snapEmptySceneScale((size === "card" ? CARD_SCALE : 1) * fit);
}

/**
 * The drawing above an empty state's title, at page size or the smaller size
 * used in a card. Decorative: the title and body say what it shows.
 */
export const EmptyScene = memo(function EmptyScene({
  kind,
  size = "page",
  week,
  day,
  fit = 1,
  tinted = false,
  onBlue = false,
}: {
  kind: EmptySceneKind;
  size?: "page" | "card";
  /** A share of the full size, where the state has less room than the drawing needs. */
  fit?: number;
  /** The viewer's week, for the two "this week" scenes. */
  week?: EmptySceneWeek;
  /** The day the screen is on, for the day scene's tile. */
  day?: EmptySceneDay;
  /** Sits on a colored ground, such as Home's blue wash, rather than the page or a card. */
  tinted?: boolean;
  /** Sits over the blue at the top of Home's wash (see `useWashInk`). */
  onBlue?: boolean;
}) {
  const themeShade = EMPTY_SCENE_SHADE[useIsDarkMode() ? "dark" : "light"];
  const shade = onBlue
    ? {
        color: ON_BLUE_SHADE.color,
        opacity: ON_BLUE_SHADE.opacity,
        tintedOpacity: ON_BLUE_SHADE.opacity,
      }
    : themeShade;
  const scale = sceneScale(size, fit);
  const units = getEmptySceneUnits(kind);
  const { cuts, layer } = layerScene(sceneShapes(kind, week, day), shade.color, units);
  return (
    <Svg
      accessibilityElementsHidden
      height={Math.round(units * scale)}
      importantForAccessibility="no-hide-descendants"
      viewBox={`0 0 ${EMPTY_SCENE_WIDTH} ${units}`}
      width={Math.round(EMPTY_SCENE_WIDTH * scale)}
    >
      <Defs>{cuts}</Defs>
      <G
        fill="none"
        opacity={tinted ? shade.tintedOpacity : shade.opacity}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {layer}
      </G>
    </Svg>
  );
});

function sceneShapes(
  kind: EmptySceneKind,
  week: EmptySceneWeek | undefined,
  day: EmptySceneDay | undefined,
): readonly EmptySceneShape[] {
  if (week && (kind === "me-week-empty" || kind === "me-week-done")) {
    return weekSceneShapes(kind, week);
  }
  if (day && isDayScene(kind)) return daySceneShapes(day, kind);
  return EMPTY_SCENES[kind];
}

/**
 * The scene in one color, each run of `ground` shapes cut through everything
 * drawn before it with a mask, so the background shows through the cut.
 */
function layerScene(
  shapes: readonly EmptySceneShape[],
  color: string,
  height: number,
): { cuts: ReactNode[]; layer: ReactNode[] } {
  const cuts: ReactNode[] = [];
  let layer: ReactNode[] = [];
  let pending: EmptySceneShape[] = [];
  const cut = () => {
    if (pending.length === 0) return;
    const id = `cut${cuts.length}`;
    cuts.push(
      <Mask
        height={height}
        id={id}
        key={id}
        maskUnits="userSpaceOnUse"
        width={EMPTY_SCENE_WIDTH}
        x={0}
        y={0}
      >
        <Rect fill="#FFFFFF" height={height} width={EMPTY_SCENE_WIDTH} />
        <G fill="none" strokeLinecap="round" strokeLinejoin="round">
          {pending.map((shape, index) => renderShape(shape, index, HOLE))}
        </G>
      </Mask>,
    );
    layer = [
      <G key={id} mask={`url(#${id})`}>
        {layer}
      </G>,
    ];
    pending = [];
  };
  shapes.forEach((shape, index) => {
    if (shape.fill === "ground" || shape.stroke === "ground") {
      pending.push(shape);
      return;
    }
    cut();
    layer.push(renderShape(shape, index, { ink: color, ground: color }));
  });
  cut();
  return { cuts, layer };
}

/** A mask hides what it paints black. */
const HOLE = { ink: "#000000", ground: "#000000" };

function renderShape(shape: EmptySceneShape, key: number, paint: { ink: string; ground: string }) {
  const dashed = shape.dash ? dashedOutline(shape) : null;
  const common = {
    fill: shape.fill ? paint[shape.fill] : "none",
    stroke: shape.stroke ? paint[shape.stroke] : undefined,
    strokeWidth: shape.strokeWidth,
    strokeDasharray: dashed?.dash ?? shape.dash,
    strokeDashoffset: dashed?.offset,
    strokeLinecap: dashed?.linecap ?? shape.linecap,
    transform: shape.transform,
  };
  if (dashed) return <Path {...common} d={dashed.d} key={key} />;
  switch (shape.shape) {
    case "rect":
      return (
        <Rect
          {...common}
          height={shape.height}
          key={key}
          rx={shape.rx}
          width={shape.width}
          x={shape.x}
          y={shape.y}
        />
      );
    case "circle":
      return <Circle {...common} cx={shape.cx} cy={shape.cy} key={key} r={shape.r} />;
    case "path":
      return <Path {...common} d={shape.d} key={key} />;
    case "text":
      return (
        <Text
          {...common}
          fontFamily={mobileTypography.fontFamily.bold}
          // Scene units, scaled with the drawing; not a text style.
          fontSize={shape.size}
          key={key}
          letterSpacing={shape.letterSpacing}
          textAnchor="middle"
          x={shape.x}
          y={shape.y}
        >
          {shape.text}
        </Text>
      );
  }
}

/**
 * A dashed shape as a path that starts where SVG's does, with its dashes evened
 * out and square ends like a CSS dashed border (owner, 2026-11-30): round ends
 * soften every dash into its neighbours.
 */
function dashedOutline(
  shape: EmptySceneShape,
): { d: string; dash: string; offset: number; linecap: "butt" | "round" } | null {
  if (!shape.dash || shape.shape === "text") return null;
  const d =
    shape.shape === "rect"
      ? rectOutline(shape.x, shape.y, shape.width, shape.height, shape.rx)
      : shape.shape === "circle"
        ? circleOutline(shape.cx, shape.cy, shape.r)
        : shape.d;
  const cornered = shape.shape === "path" ? cornerDash(d, shape.dash) : null;
  if (cornered) return { ...cornered, linecap: shape.linecap ?? "butt" };
  const measured = measurePath(d);
  const rect = shape.shape === "rect";
  const dash = measured ? fitDash(shape.dash, measured.length, measured.closed, rect) : shape.dash;
  return {
    d,
    dash,
    // A rect's outline starts mid-top; half a dash back centres one there.
    offset: rect ? Number(dash.split(" ")[0]) / 2 : 0,
    linecap: shape.linecap ?? "butt",
  };
}
