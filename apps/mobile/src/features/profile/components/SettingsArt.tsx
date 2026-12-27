import type { ReactNode } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";

export type SettingsArtName =
  "details" | "security" | "devices" | "notifications" | "privacy" | "calendar" | "appearance";

type Tones = {
  /** The one object, in a single tone. */
  main: string;
  /** A second, separate object standing in front of it. */
  second: string;
  /** A mark on the second object. */
  mark: string;
  alert: string;
  /** The page, for the gap that parts the two objects. */
  gap: string;
};

const LIGHT = { main: "#2563EB", second: "#8FB3FA", mark: "#1D4ED8", alert: "#E5342B" };
const DARK = { main: "#5B8DF6", second: "#BCD1FD", mark: "#1E3A8A", alert: "#FF453A" };
const WHITE = "#FFFFFF";

const DRAWINGS: Record<SettingsArtName, (tones: Tones) => ReactNode> = {
  details: ({ main }) => (
    <>
      <Rect fill={main} height={74} rx={12} width={104} x={8} y={18} />
      <Circle cx={37} cy={46} fill={WHITE} r={9} />
      <Path d="M21 76a16 16 0 0 1 32 0z" fill={WHITE} />
      <Rect fill={WHITE} height={7} rx={3.5} width={36} x={64} y={36} />
      <Rect fill={WHITE} height={7} rx={3.5} width={26} x={64} y={51} />
      <Rect fill={WHITE} height={7} rx={3.5} width={32} x={64} y={66} />
    </>
  ),
  security: ({ main }) => (
    <>
      <Path d="M60 8l38 13v29c0 25-16 40-38 50-22-10-38-25-38-50V21z" fill={main} />
      <Circle cx={60} cy={47} fill={WHITE} r={11} />
      <Path d="M55 52h10l4 22H51z" fill={WHITE} />
    </>
  ),
  devices: ({ main, second, mark, gap }) => (
    <>
      <Rect fill={main} height={58} rx={9} width={84} x={10} y={18} />
      <Rect fill={WHITE} height={42} rx={4} width={68} x={18} y={26} />
      <Rect fill={main} height={10} rx={5} width={100} x={2} y={78} />
      <Rect fill={gap} height={66} rx={12} width={44} x={72} y={36} />
      <Rect fill={second} height={58} rx={9} width={36} x={76} y={40} />
      <Path
        d="M86 69l6 6 11-12"
        fill="none"
        stroke={mark}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={5}
      />
    </>
  ),
  notifications: ({ main, alert, gap }) => (
    <>
      <Path d="M26 78V50a34 34 0 0 1 68 0v28l8 10H18z" fill={main} />
      <Path d="M48 93h24a12 12 0 0 1-24 0z" fill={main} />
      <Circle cx={91} cy={26} fill={gap} r={15} />
      <Circle cx={91} cy={26} fill={alert} r={11} />
    </>
  ),
  privacy: ({ main, second, mark, gap }) => (
    <>
      <Rect fill={main} height={84} rx={10} width={62} x={20} y={10} />
      <Rect fill={WHITE} height={7} rx={3.5} width={38} x={32} y={28} />
      <Rect fill={WHITE} height={7} rx={3.5} width={28} x={32} y={43} />
      <Path d="M76 66v-8a14 14 0 0 1 28 0v8" fill="none" stroke={second} strokeWidth={8} />
      <Rect fill={gap} height={42} rx={12} width={52} x={64} y={60} />
      <Rect fill={second} height={34} rx={8} width={44} x={68} y={64} />
      <Circle cx={90} cy={81} fill={mark} r={5} />
    </>
  ),
  calendar: ({ main, second, mark, gap }) => (
    <>
      <Rect fill={main} height={78} rx={12} width={84} x={14} y={16} />
      <Rect fill={gap} height={5} width={84} x={14} y={36} />
      <Rect fill={main} height={18} rx={4} width={8} x={32} y={8} />
      <Rect fill={main} height={18} rx={4} width={8} x={72} y={8} />
      <Rect fill={WHITE} height={10} rx={3} width={12} x={26} y={50} />
      <Rect fill={WHITE} height={10} rx={3} width={12} x={26} y={70} />
      <Rect fill={WHITE} height={10} rx={3} width={12} x={50} y={50} />
      <Rect fill={WHITE} height={10} rx={3} width={12} x={50} y={70} />
      <Circle cx={90} cy={80} fill={gap} r={24} />
      <Circle cx={90} cy={80} fill={second} r={20} />
      <Path
        d="M81 77a10 10 0 0 1 17-3M99 83a10 10 0 0 1-17 3M98 67v8h-8M82 93v-8h8"
        fill="none"
        stroke={mark}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3.5}
      />
    </>
  ),
  appearance: ({ main }) => (
    <>
      <Circle cx={60} cy={54} fill="none" r={38} stroke={main} strokeWidth={8} />
      <Path d="M60 16a38 38 0 0 1 0 76z" fill={main} />
    </>
  ),
};

/**
 * A settings page's drawing, in DubGrid's blue. One object is one solid tone,
 * a second object a lighter one, and only the bell's dot is another color
 * (owner, 2026-12-27).
 */
export function SettingsArt({ name }: { name: SettingsArtName }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  return (
    <Svg height={94} viewBox="0 0 120 108" width={104}>
      {DRAWINGS[name]({ ...(isDark ? DARK : LIGHT), gap: mobileColors.background })}
    </Svg>
  );
}
