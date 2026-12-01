import { memo } from "react";
import Svg, { Circle, G, Path, Rect, Text } from "react-native-svg";
import { useMobileColors } from "../../providers/ThemeModeProvider";
import { mobileTypography } from "../../theme/tokens";
import {
  EMPTY_SCENE_HEIGHT,
  EMPTY_SCENE_WIDTH,
  EMPTY_SCENES,
  type EmptySceneKind,
  type EmptySceneShape,
} from "./scenes";
import { daySceneShapes, type EmptySceneDay } from "./day-scene";
import { weekSceneShapes, type EmptySceneWeek } from "./week-scene";
import { circleOutline, fitDash, measurePath, rectOutline } from "./outline";

/** Inside a card the scene draws at this share of its page size. */
const CARD_SCALE = 0.6;

/**
 * Scales land on twentieths, where 200 by 140 is still whole points in both
 * directions: the drawing keeps its exact proportions, with no fractional
 * offset from centring it in a box of another shape.
 */
export function snapEmptySceneScale(scale: number): number {
  return Math.max(1, Math.floor(scale * 20 + 1e-6)) / 20;
}

/** The drawing's height at full size. */
export function getEmptySceneHeight(size: "page" | "card"): number {
  return EMPTY_SCENE_HEIGHT * (size === "card" ? CARD_SCALE : 1);
}

/** The height the drawing takes on screen at this share of its size. */
export function getShownEmptySceneHeight(size: "page" | "card", fit: number): number {
  return Math.round(EMPTY_SCENE_HEIGHT * sceneScale(size, fit));
}

function sceneScale(size: "page" | "card", fit: number): number {
  return snapEmptySceneScale((size === "card" ? CARD_SCALE : 1) * fit);
}

/**
 * The drawing above an empty state's title. `page` sits on the grouped page
 * and `card` on a card, which decides the ground colour the details are cut
 * out in. Decorative: the title and body say what it shows.
 */
export const EmptyScene = memo(function EmptyScene({
  kind,
  size = "page",
  week,
  day,
  fit = 1,
}: {
  kind: EmptySceneKind;
  size?: "page" | "card";
  /** A share of the full size, where the state has less room than the drawing needs. */
  fit?: number;
  /** The viewer's week, for the two "this week" scenes. */
  week?: EmptySceneWeek;
  /** The day the screen is on, for the day scene's tile. */
  day?: EmptySceneDay;
}) {
  const mobileColors = useMobileColors();
  const scale = sceneScale(size, fit);
  const paint = {
    ink: mobileColors.emptySceneInk,
    ground: size === "card" ? mobileColors.surface : mobileColors.background,
  };
  return (
    <Svg
      accessibilityElementsHidden
      height={Math.round(EMPTY_SCENE_HEIGHT * scale)}
      importantForAccessibility="no-hide-descendants"
      viewBox={`0 0 ${EMPTY_SCENE_WIDTH} ${EMPTY_SCENE_HEIGHT}`}
      width={Math.round(EMPTY_SCENE_WIDTH * scale)}
    >
      <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        {sceneShapes(kind, week, day).map((shape, index) => renderShape(shape, index, paint))}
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
  if (day && kind === "team-day-empty") return daySceneShapes(day);
  return EMPTY_SCENES[kind];
}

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
