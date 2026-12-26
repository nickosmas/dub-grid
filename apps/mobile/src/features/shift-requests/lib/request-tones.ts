import type { ShiftRequestBannerTone } from "@dubgrid/domain";
import type { MobileColors } from "../../../shared/theme/tokens";

/**
 * A request's status color, behind its white glyph: on its banner, a face's
 * badge, a swap's disc and the shift it touches. The same in both themes,
 * deep enough to carry the glyph.
 */
const FILL: Record<ShiftRequestBannerTone, string> = {
  gained: "#16A34A",
  changed: "#D97706",
  handed_on: "#737373",
  lost: "#DC2626",
  none: "#737373",
  teammate: "#475569",
  manager: "#D97706",
};

export function requestToneFill(tone: ShiftRequestBannerTone): string {
  return FILL[tone];
}

const TINT = {
  gained: "successSoft",
  changed: "warningSoft",
  handed_on: "surfaceSecondary",
  lost: "dangerSoft",
  none: "surfaceSecondary",
  teammate: "surfaceSecondary",
  manager: "warningSoft",
} as const satisfies Record<ShiftRequestBannerTone, keyof MobileColors>;

/** The banner's own fill, the status color's soft tint. */
export function requestToneTint(tone: ShiftRequestBannerTone, colors: MobileColors): string {
  return colors[TINT[tone]];
}
