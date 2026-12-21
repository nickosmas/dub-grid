import { createContext, useContext, type ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import { mobileSpace } from "../theme/tokens";
import { FULL_SHEET_TOP_GAP, IOS_GRABBER_SPACE } from "./sheet-open-size";

export type RevealSheetProps = {
  visible: boolean;
  onDismiss: () => void;
  /** Whether it is pulled up, showing its body. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Always in view, so it holds what matters. */
  header: ReactNode;
  /** What pulling up shows, between the header and footer; null leaves nothing to pull up to. */
  body: ReactNode;
  /** Its actions, which keep their place at the foot as it opens and folds. */
  footer?: ReactNode;
  accessibilityLabel: string;
};

/** How far the sheet is pulled up: 0 at rest, 1 open. */
export const RevealProgressContext = createContext<SharedValue<number> | null>(null);

export function useRevealProgress(): SharedValue<number> | null {
  return useContext(RevealProgressContext);
}

export type RevealSizes = { header: number; body: number; footer: number };

/**
 * How far short of the screen's room a full-height sheet's body starts, so it
 * is never taller than the sheet and its last row never sits under the footer.
 * The sheet reports its own height once it is open.
 */
const FULL_SHEET_SLACK = 32;

/**
 * The heights an iOS reveal sheet rests at, without the home indicator's
 * inset, which the system adds: its header and footer, then all of it.
 */
export function revealSheetDetents({
  sizes,
  topInset,
  bottomInset,
  windowHeight,
}: {
  sizes: RevealSizes;
  topInset: number;
  bottomInset: number;
  windowHeight: number;
}): { snapPoints: (number | "full")[]; bodyHeight: number } {
  const rest = IOS_GRABBER_SPACE + sizes.header + (sizes.footer || mobileSpace.lg);
  const room = windowHeight - topInset - FULL_SHEET_TOP_GAP - bottomInset;
  // A header and footer that fill the screen leave no lower rest.
  if (rest >= room) return { snapPoints: ["full"], bodyHeight: sizes.body };
  if (sizes.body === 0) return { snapPoints: [rest], bodyHeight: 0 };
  if (rest + sizes.body < room) {
    return { snapPoints: [rest, rest + sizes.body], bodyHeight: sizes.body };
  }
  return { snapPoints: [rest, "full"], bodyHeight: Math.max(room - rest - FULL_SHEET_SLACK, 0) };
}
