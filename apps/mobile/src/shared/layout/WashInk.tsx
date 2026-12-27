import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  measure,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import type { HolidayLook } from "@dubgrid/domain";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import { homeWash } from "../theme/home-wash";

/** What a piece of text sits on: Home's blue, or the light the wash fades into. */
export type WashTone = "blue" | "light";

/** Words on the wash itself, a control with a dark track of its own, or a drawing. */
export type WashPiece = "words" | "control" | "drawing";

type WashInkValue = {
  /** Bumped by every scroll and layout under the wash, so each piece measures again. */
  tick: SharedValue<number>;
  /** The wash's height in points, from the top of the window. */
  height: number;
  /** How far down the wash, as a fraction, each kind of piece turns from white to dark. */
  turns: Record<WashPiece, number>;
  /** One tone throughout, on a ground that isn't the wash. */
  fixed?: WashTone;
};

const WashInkContext = createContext<WashInkValue | null>(null);

// The contrast formula has near-black draw level with white at 0.18, but on a
// color that strong near-black reads half as well, so words stay white to where
// white still clears 3:1, a bold heading's floor (owner, 2026-12-26). The small
// words beside a heading turn with it. `homeWash` keeps the caption, small type
// at rest, where white clears 4.5:1.
export const TURN_LUMINANCE: Record<WashPiece, number> = {
  words: 0.3,
  control: 0.3,
  drawing: 0.6,
};

function channel(hex: string, start: number): number {
  return parseInt(hex.slice(start, start + 2), 16) / 255;
}

function relativeLuminance([r, g, b]: readonly number[]): number {
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * The fraction down a top-to-bottom gradient where its luminance first passes
 * what white ink can sit on; 1 when it never does.
 */
export function washTurn(
  colors: readonly string[],
  locations: readonly number[],
  maxLuminance = TURN_LUMINANCE.words,
): number {
  const rgb = colors.map((hex) => [channel(hex, 1), channel(hex, 3), channel(hex, 5)]);
  for (let step = 0; step <= 400; step += 1) {
    const at = step / 400;
    const next = locations.findIndex((location) => location >= at);
    let color: readonly number[];
    if (next <= 0) {
      color = rgb[next === -1 ? rgb.length - 1 : 0];
    } else {
      const span = locations[next] - locations[next - 1];
      const mix = span === 0 ? 1 : (at - locations[next - 1]) / span;
      color = rgb[next].map((value, i) => rgb[next - 1][i] + (value - rgb[next - 1][i]) * mix);
    }
    if (relativeLuminance(color) > maxLuminance) return at;
  }
  return 1;
}

function lightTurns(look: HolidayLook | null | undefined): Record<WashPiece, number> {
  const { colors, locations } = homeWash(look, false);
  const at = (piece: WashPiece) => washTurn(colors, locations, TURN_LUMINANCE[piece]);
  return { words: at("words"), control: at("control"), drawing: at("drawing") };
}

const allAt = (turn: number) => ({ words: turn, control: turn, drawing: turn });

/**
 * Wraps a page drawn on Home's blue wash (`HomeGlassWash`), fixed from the top
 * of the window down `height` points. Text under it that asks `useWashInk`
 * turns white over the blue and dark over the light as the page scrolls. In
 * dark mode the wash stays dark all the way down, so nothing changes. `look`
 * is the holiday's, when the wash wears one.
 */
export function WashInkProvider({
  height,
  look,
  turn,
  children,
}: {
  height: number;
  look?: HolidayLook | null;
  /** Where the ground turns light, as a fraction of `height`, when it isn't the wash's own. */
  turn?: number;
  children: ReactNode;
}) {
  const isDark = useIsDarkMode();
  const tick = useSharedValue(0);
  // A new window size (rotation, the Duo folding) moves everything on the wash.
  useEffect(() => {
    tick.value += 1;
  }, [height, isDark, look, turn, tick]);
  const value = useMemo(
    () =>
      isDark || height <= 0
        ? null
        : {
            tick,
            height,
            turns: turn == null ? lightTurns(look) : allAt(turn),
          },
    [isDark, height, look, turn, tick],
  );
  return <WashInkContext.Provider value={value}>{children}</WashInkContext.Provider>;
}

/**
 * A card's own surface over the wash: its ground never changes as the page
 * scrolls, so nothing inside follows the wash.
 */
export function WashInkOff({ children }: { children: ReactNode }) {
  return <WashInkContext.Provider value={null}>{children}</WashInkContext.Provider>;
}

/** One tone for everything inside, on a picture that keeps its colors as the page scrolls. */
export function WashInkFixed({ tone, children }: { tone: WashTone; children: ReactNode }) {
  const tick = useSharedValue(0);
  const value = useMemo(() => ({ tick, height: 0, turns: allAt(1), fixed: tone }), [tick, tone]);
  return <WashInkContext.Provider value={value}>{children}</WashInkContext.Provider>;
}

/** The counter a scroll view under the wash bumps as it scrolls, or null off the wash. */
export function useWashInkTick(): SharedValue<number> | null {
  return useContext(WashInkContext)?.tick ?? null;
}

/**
 * Where this piece sits on Home's wash: attach `ref` and `onLayout` to an
 * `Animated.View` around it. `tone` is null off the wash (or in dark mode),
 * so the piece keeps its own colors; otherwise it starts at `initial` until
 * measured and follows the scroll after that.
 */
export function useWashInk(initial: WashTone, piece: WashPiece = "words") {
  const wash = useContext(WashInkContext);
  const ref = useAnimatedRef<Animated.View>();
  const [tone, setTone] = useState<WashTone>(initial);
  const tick = wash?.tick;
  const height = wash?.height ?? 0;
  const turn = wash?.turns[piece] ?? 1;

  useAnimatedReaction(
    () => {
      if (tick == null || height <= 0) return -1;
      // Read so a scroll or layout runs this again.
      tick.value;
      const frame = measure(ref);
      if (frame == null) return -1;
      return (frame.pageY + frame.height / 2) / height > turn ? 1 : 0;
    },
    (next, previous) => {
      if (next >= 0 && next !== previous) runOnJS(setTone)(next === 1 ? "light" : "blue");
    },
    [tick, height, turn],
  );

  return {
    ref,
    tone: wash == null ? null : (wash.fixed ?? tone),
    /** On a wash that thins down the page, rather than a picture's one ground. */
    thins: wash != null && wash.fixed == null,
    onLayout: () => {
      if (tick) tick.value += 1;
    },
  };
}

/**
 * `useWashInk` around its children, for a piece drawn in place: `children`
 * gets the tone, null off the wash.
 */
export function WashInk({
  initial,
  piece,
  style,
  children,
}: {
  initial: WashTone;
  piece?: WashPiece;
  style?: StyleProp<ViewStyle>;
  children: (tone: WashTone | null) => ReactNode;
}) {
  const { ref, tone, onLayout } = useWashInk(initial, piece);
  return (
    <Animated.View ref={ref} onLayout={onLayout} style={style}>
      {children(tone)}
    </Animated.View>
  );
}
