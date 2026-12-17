import { useEffect, useSyncExternalStore } from "react";
import { calmFrostSolidColors, calmGlassSolidColors, type MobileColors } from "../theme/tokens";

/** The tab bar over a picture: its colors and whether its material is dark. */
export type SceneTabBar = { colors: MobileColors; isDark: boolean };

const BAR = {
  deep: { colors: { ...calmGlassSolidColors, surface: "#141B31" }, isDark: true },
  pale: { colors: calmFrostSolidColors, isDark: false },
} as const satisfies Record<string, SceneTabBar>;

let current: SceneTabBar | null = null;
const listeners = new Set<() => void>();
function set(next: SceneTabBar | null) {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The picture in front sets the tab bar's tone; null off a picture, where the bar keeps the app's theme. */
export function useSceneTabBar(): SceneTabBar | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/** While `tone` is set, the tab bar follows the picture this screen stands on. */
export function useTabBarFollowsScene(tone: keyof typeof BAR | null) {
  useEffect(() => {
    if (!tone) return;
    const mine = BAR[tone];
    set(mine);
    return () => {
      if (current === mine) set(null);
    };
  }, [tone]);
}
