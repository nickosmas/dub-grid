import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { hasSideColumn } from "./screen-layout";
import { isFoldingPhone, WIDE_SHEET_MIN_WIDTH } from "./sheet-open-size";

/** How far the iPhone Duo's floating sheet stands in from each side (measured on iOS 27). */
export const DUO_SHEET_INSET = 8;

export type SideColumnPadding = { paddingLeft: number; paddingRight: number };

/**
 * What keeps a sheet's content clear of the closed iPhone Duo's side column,
 * whose camera would otherwise cover the X in the sheet's corner. Null on every
 * other screen, and opened out, where a sheet stands clear of the column.
 */
export function useSideColumnPadding(): SideColumnPadding | null {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const folding = isFoldingPhone({
    isIos: Platform.OS === "ios",
    isPad: Platform.OS === "ios" && Platform.isPad,
    windowWidth,
    windowHeight,
  });
  if (!folding || windowWidth >= WIDE_SHEET_MIN_WIDTH || !hasSideColumn(insets)) return null;
  return {
    paddingLeft: Math.max(insets.left - DUO_SHEET_INSET, 0),
    paddingRight: Math.max(insets.right - DUO_SHEET_INSET, 0),
  };
}
