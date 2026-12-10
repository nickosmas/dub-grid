import { memo, type ReactNode } from "react";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  SCENE_HEIGHT,
  SCENE_WIDTH,
  mixHex,
  scenePalette,
  sunCrispness,
  sunPosition,
  type CalmScene,
  type ScenePalette,
} from "../lib/scene";
import { timeOfDay, type Sun } from "../lib/sun";

const STARS = [
  [30, 36],
  [92, 22],
  [168, 44],
  [236, 26],
  [290, 52],
  [352, 30],
  [262, 132],
  [300, 148],
  [44, 490],
  [112, 540],
  [176, 478],
  [224, 572],
  [262, 506],
  [372, 462],
  [60, 590],
  [150, 600],
  [356, 578],
] as const;
const STAR = "#E6ECFA";

function Stars() {
  return STARS.map(([x, y], index) => (
    <Circle
      key={`${x}:${y}`}
      cx={x}
      cy={y}
      fill={STAR}
      opacity={index % 2 ? 0.45 : 0.75}
      r={index % 3 ? 1 : 1.5}
    />
  ));
}

function Moon({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} fill={color} opacity={0.07} r={42} />
      <Path
        d={`M${x + 6} ${y - 23}A24 24 0 1 0 ${x + 23} ${y + 8}A19 19 0 0 1 ${x + 6} ${y - 23}Z`}
        fill={color}
      />
    </G>
  );
}

/** Low, a crisp disc. High, a soft glare, so nothing hard-edged sits behind the words. */
function SunDisc({
  x,
  y,
  radius,
  color,
  isDark,
}: {
  x: number;
  y: number;
  radius: number;
  color: string;
  isDark: boolean;
}) {
  const crisp = sunCrispness(y);
  return (
    <>
      <Circle
        cx={x}
        cy={y}
        fill="url(#glare)"
        opacity={(1 - crisp) * (isDark ? 0.34 : 1)}
        r={170}
      />
      {crisp > 0 ? (
        <G opacity={crisp}>
          <Circle cx={x} cy={y} fill={color} opacity={isDark ? 0.1 : 0.22} r={radius * 2.1} />
          <Circle cx={x} cy={y} fill={color} opacity={isDark ? 0.16 : 0.35} r={radius * 1.5} />
          <Circle cx={x} cy={y} fill={color} r={radius} />
        </G>
      ) : null}
    </>
  );
}

const HILL_PATHS = [
  "M0 646C70 608 132 604 200 634S330 672 390 624V844H0Z",
  "M0 710C62 726 118 672 196 684S318 740 390 700V844H0Z",
  "M0 780C84 746 160 758 226 776S344 792 390 766V844H0Z",
] as const;

function Hills({ palette }: { palette: ScenePalette }) {
  return HILL_PATHS.map((d, index) => <Path key={d} d={d} fill={palette.hill[index]} />);
}

function Cloud({
  x,
  y,
  scale,
  opacity,
  color,
}: {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  color: string;
}) {
  return (
    <G opacity={opacity} transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect fill={color} height={28} rx={14} width={130} x={0} y={22} />
      <Circle cx={46} cy={26} fill={color} r={24} />
      <Circle cx={80} cy={24} fill={color} r={19} />
    </G>
  );
}

function Balloon({
  x,
  y,
  scale,
  outer,
  inner,
}: {
  x: number;
  y: number;
  scale: number;
  outer: string;
  inner: string;
}) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Path
        d="M0-40C24-40 38-23 38-3C38 18 18 31 8 44H-8C-18 31-38 18-38-3C-38-23-24-40 0-40Z"
        fill={outer}
      />
      <Path
        d="M0-40C10-40 15-23 15-3C15 18 8 31 4 44H-4C-8 31-15 18-15-3C-15-23-10-40 0-40Z"
        fill={inner}
      />
      <Path d="M-7 45L-5 55M7 45L5 55" stroke={outer} strokeWidth={1.6} />
      <Rect fill={outer} height={10} rx={3} width={14} x={-7} y={55} />
    </G>
  );
}

type SceneProps = {
  palette: ScenePalette;
  sun: Sun;
  isDark: boolean;
  isNight: boolean;
  /** A dark theme or a night sky, where pale things dim. */
  isDim: boolean;
};

function SunInSky({ scene, palette, sun, isDark }: SceneProps & { scene: CalmScene }) {
  if (sun.elevation <= -6) return null;
  return <SunDisc {...sunPosition(scene, sun)} color={palette.sun} isDark={isDark} />;
}

function NightSky({ palette, isNight }: SceneProps) {
  return isNight ? (
    <>
      <Stars />
      <Moon color={palette.sun} x={318} y={528} />
    </>
  ) : null;
}

/** A still lake and nothing overhead: no sun, moon or stars beside a bereavement. */
function Lake({ palette }: SceneProps) {
  const [far, near] = palette.hill;
  return (
    <>
      <Path d="M0 636C90 634 150 590 232 596S340 632 390 628V660H0Z" fill={far} />
      <Path d="M0 652C80 652 130 632 190 636S320 652 390 650V660H0Z" fill={near} opacity={0.7} />
      <Rect fill={near} height={184} opacity={0.62} width={390} y={660} />
      <Path d="M0 660H390V672C330 672 300 704 232 708S90 676 0 672Z" fill={far} opacity={0.5} />
      <Rect fill={palette.lit} height={2} opacity={0.35} rx={1} width={150} x={60} y={690} />
      <Rect fill={palette.lit} height={2} opacity={0.3} rx={1} width={120} x={200} y={762} />
    </>
  );
}

function Peaks(props: SceneProps) {
  const [far, middle, near] = props.palette.hill;
  return (
    <>
      <NightSky {...props} />
      <Path
        d="M0 660L58 590Q66 582 74 590L128 648L206 556Q216 546 226 556L300 634L338 594Q346 586 354 594L390 630V844H0Z"
        fill={far}
      />
      <Path
        d="M0 700L84 640Q94 634 104 640L180 692L276 618Q286 612 296 618L390 688V844H0Z"
        fill={middle}
      />
      <Path d="M0 780C84 742 160 756 226 772S344 780 390 756V844H0Z" fill={near} />
    </>
  );
}

function Mist(props: SceneProps) {
  const [far, middle, near] = props.palette.hill;
  return (
    <>
      <NightSky {...props} />
      <Path d={HILL_PATHS[0]} fill={far} opacity={0.75} />
      <Ellipse
        cx={90}
        cy={668}
        fill="url(#mist)"
        opacity={props.isDim ? 0.6 : 1}
        rx={260}
        ry={44}
      />
      <Path d={HILL_PATHS[1]} fill={middle} opacity={0.8} />
      <Ellipse
        cx={310}
        cy={728}
        fill="url(#mist)"
        opacity={props.isDim ? 0.5 : 0.9}
        rx={240}
        ry={40}
      />
      <Path d={HILL_PATHS[2]} fill={near} opacity={0.85} />
    </>
  );
}

/** Drawn mirrored, so the island stands on the right; the sun's place is mirrored to match. */
function Sea(props: SceneProps) {
  const { palette, sun, isNight, isDim } = props;
  const time = timeOfDay(sun);
  const sunX = sunPosition("sea", sun).x;
  const isLow = time === "dawn" || time === "evening";
  const glints = isNight || (isLow && sun.elevation > -1 && sunX > 120);
  return (
    <G transform="translate(390 0) scale(-1 1)">
      {isNight ? (
        <>
          <Stars />
          <Moon color={palette.sun} x={306} y={520} />
        </>
      ) : (
        <SunInSky {...props} scene="sea" />
      )}
      <Rect fill={palette.sea[0]} height={224} width={390} y={620} />
      {glints
        ? (
            [
              [60, 628, 0.6],
              [36, 640, 0.45],
              [52, 653, 0.3],
            ] as const
          ).map(([width, y, opacity]) => (
            <Rect
              key={y}
              fill={palette.sun}
              height={3}
              opacity={opacity}
              rx={1.5}
              width={width}
              x={(isNight ? 292 : sunX) - width / 2}
              y={y}
            />
          ))
        : null}
      <Path d="M0 620C18 598 52 584 84 600C104 608 118 614 132 620Z" fill={palette.hill[2]} />
      <G transform="translate(190 642)">
        <Path d="M0-52V-6H-28Z" fill={isDim ? "#AEBBDC" : "#FFFFFF"} />
        <Path d="M4-42V-6H24Z" fill={isDim ? "#8C9CC8" : "#EEF3FC"} />
        <Path d="M-32-3H30L22 10H-22Z" fill={isDim ? "#6C7DB2" : "#6F8FCC"} />
      </G>
      <Path
        d="M0 694C50 682 90 682 140 694S240 706 290 694S360 684 390 692V844H0Z"
        fill={palette.sea[1]}
      />
      <Path d={NEAR_WAVE} fill={nearWave(palette, isDim)} />
    </G>
  );
}

const NEAR_WAVE = "M0 772C60 758 110 760 160 772S270 784 320 772S370 764 390 768V844H0Z";
const nearWave = (palette: ScenePalette, isDim: boolean) =>
  mixHex(palette.sea[1], isDim ? "#0A0F1E" : "#6E9BD3", 0.28);

function Balloons(props: SceneProps) {
  const { palette, sun, isNight, isDim } = props;
  const time = timeOfDay(sun);
  const coral = isDim ? "#8C6F8E" : time === "day" ? "#EDB3A6" : "#E2A2A0";
  return (
    <>
      {isNight ? (
        <>
          <Stars />
          <Moon color={palette.sun} x={62} y={528} />
        </>
      ) : null}
      <Balloon inner={isDim ? "#B79AA6" : "#FBE3D2"} outer={coral} scale={0.95} x={292} y={530} />
      <Balloon
        inner={isDim ? "#8296CE" : "#C9D9F6"}
        outer={isDim ? "#5A72B4" : "#86A4DE"}
        scale={0.5}
        x={152}
        y={566}
      />
      <Hills palette={palette} />
    </>
  );
}

function Clouds(props: SceneProps) {
  const { palette, isNight, isDim } = props;
  return (
    <>
      <NightSky {...props} />
      {isNight ? (
        <Cloud color={palette.lit} opacity={0.6} scale={0.85} x={150} y={548} />
      ) : (
        <Cloud color={palette.lit} opacity={isDim ? 0.55 : 0.9} scale={0.95} x={236} y={486} />
      )}
      <Cloud
        color={palette.lit}
        opacity={isDim ? 0.4 : 0.7}
        scale={0.7}
        x={28}
        y={isNight ? 500 : 546}
      />
      <Hills palette={palette} />
    </>
  );
}

function drawScene(scene: CalmScene, props: SceneProps): ReactNode {
  switch (scene) {
    case "sea":
      return <Sea {...props} />;
    case "balloons":
      return <Balloons {...props} />;
    case "clouds":
      return <Clouds {...props} />;
    case "mist":
      return <Mist {...props} />;
    case "lake":
      return <Lake {...props} />;
    case "peaks":
      return <Peaks {...props} />;
    case "sun":
      return (
        <>
          {props.isNight ? <NightSky {...props} /> : <SunInSky {...props} scene="sun" />}
          <Hills palette={props.palette} />
        </>
      );
    case "hills":
      return (
        <>
          <NightSky {...props} />
          <Hills palette={props.palette} />
        </>
      );
  }
}

/** The color the scene ends on at its foot. */
export function sceneFootColor(scene: CalmScene, palette: ScenePalette, isDim: boolean): string {
  if (scene === "sea") return nearWave(palette, isDim);
  if (scene === "lake") return mixHex(palette.sky[2], palette.hill[1], 0.62);
  return palette.hill[2];
}

/** The picture behind the calm Home: the absence picks the scene, the sun the sky. Decorative. */
export const CalmBackdrop = memo(function CalmBackdrop({
  scene,
  sun,
  isDark,
}: {
  scene: CalmScene;
  sun: Sun;
  isDark: boolean;
}) {
  const time = timeOfDay(sun);
  const isNight = time === "night";
  const palette = scenePalette(scene, time, isDark);
  return (
    <Svg
      accessibilityElementsHidden
      height="100%"
      importantForAccessibility="no-hide-descendants"
      preserveAspectRatio="xMidYMax slice"
      viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
      width="100%"
    >
      <Defs>
        <LinearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={palette.sky[0]} />
          <Stop offset="0.45" stopColor={palette.sky[1]} />
          <Stop offset="0.76" stopColor={palette.sky[2]} />
        </LinearGradient>
        <RadialGradient id="mist">
          <Stop offset="0" stopColor={palette.lit} stopOpacity={0.9} />
          <Stop offset="0.5" stopColor={palette.lit} stopOpacity={0.5} />
          <Stop offset="1" stopColor={palette.lit} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="glare">
          <Stop offset="0" stopColor="#FFFDF4" />
          <Stop offset="0.17" stopColor="#FFF6D6" stopOpacity={0.98} />
          <Stop offset="0.3" stopColor="#FFEFBF" stopOpacity={0.62} />
          <Stop offset="0.6" stopColor="#FFEFC4" stopOpacity={0.24} />
          <Stop offset="1" stopColor="#FFEFC4" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect fill="url(#sky)" height={SCENE_HEIGHT} width={SCENE_WIDTH} />
      {drawScene(scene, { palette, sun, isDark, isNight, isDim: isDark || isNight })}
    </Svg>
  );
});
