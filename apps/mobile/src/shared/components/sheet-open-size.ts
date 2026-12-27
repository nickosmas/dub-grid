import { mobileSpace } from "../theme/tokens";

/** The space `@expo/ui` puts between the grabber and a detent sheet's content. */
export const IOS_GRABBER_SPACE = 16;
/** Before the content is measured, a sheet that scrolls opens at this share. */
const UNMEASURED_OPEN_SHARE = 0.7;
/** How far below the status bar the system's full-height sheet starts. */
export const FULL_SHEET_TOP_GAP = 10;
export type SheetSizes = { header: number; content: number; footer: number };

/**
 * Whether a part was measured inside the sheet. On a wide screen the parts can
 * be laid out before the sheet has a size, at the window's width and with no
 * height: the title measured 0, the sheet shrank to fit it, and nothing in a
 * strip that short could measure any taller again. A form sheet is always
 * narrower than its window, so the width tells the two apart.
 */
export function isSheetMeasurement(input: {
  wide: boolean;
  windowWidth: number;
  width: number;
}): boolean {
  return !input.wide || input.width < input.windowWidth;
}

/** The narrowest regular-width screen, an iPad mini held tall. */
export const WIDE_SHEET_MIN_WIDTH = 744;

/** An iPhone Duo's screens are both squarer than 1.6 to 1; every other iPhone's is taller. */
const FOLDING_MAX_RATIO = 1.6;

/**
 * Whether this is an iPhone that folds, told by its shape: that is the same in
 * every pose and known at once, where the hinge reports late.
 */
export function isFoldingPhone(input: {
  isIos: boolean;
  isPad: boolean;
  windowWidth: number;
  windowHeight: number;
}): boolean {
  const { windowWidth, windowHeight } = input;
  const ratio = Math.max(windowWidth, windowHeight) / Math.min(windowWidth, windowHeight);
  return input.isIos && !input.isPad && ratio < FOLDING_MAX_RATIO;
}

/** How far down the iPhone Duo's camera, clock and battery run in the side column. */
const SIDE_COLUMN_FOOT = 160;

/**
 * Whether a sheet stands tall enough to run under the iPhone Duo's side
 * column, whose camera would cover the X in the sheet's corner.
 */
export function reachesSideColumn(input: {
  sheetHeight: number;
  windowHeight: number;
  keyboardHeight: number;
}): boolean {
  if (input.sheetHeight === 0) return false;
  return input.windowHeight - input.keyboardHeight - input.sheetHeight < SIDE_COLUMN_FOOT;
}

export type SheetOpenSizeInput = {
  isIos: boolean;
  /** iOS 26 floats a sheet that isn't full height above the screen's foot. */
  floating: boolean;
  sizes: SheetSizes;
  hasFooter: boolean;
  bottomInset: number;
  topInset: number;
  windowHeight: number;
  scrollable: boolean;
  expandable: boolean;
  /**
   * A gate hides the grabber, and `@expo/ui` then puts no space above the
   * content. Counting it anyway left a gate's detent that much taller than
   * the sheet, as empty space under its buttons. Defaults to true.
   */
  grabber?: boolean;
  /**
   * How far the footer runs into the inset iOS adds under the sheet. The
   * footer pads its own foot, so the sheet adds no gap under it.
   */
  footerBleed?: number;
  /**
   * A regular-width screen, where iOS presents a sheet as a centred form
   * sheet (iPhone Duo open). Sized to its content, `@expo/ui` passes React
   * Native only the sheet's height, so the content can't learn the width; a
   * detent sheet passes both.
   */
  wide?: boolean;
  /**
   * A phone that folds takes a detent in every pose. Going from content-sized
   * to a detent while the sheet showed can leave it deaf to touch: `@expo/ui` can drop
   * its touch handler on the way.
   */
  folding?: boolean;
  /**
   * Android's choice of sized or full screen, held while the sheet shows;
   * null before it is made, when the content decides.
   */
  androidResizable: boolean | null;
};

export type SheetOpenSize = {
  naturalHeight: number;
  overflows: boolean;
  resizable: boolean;
  snapPoints: (number | string)[] | undefined;
};

/**
 * How tall a native sheet opens: as tall as its content, and full height only
 * when the content is taller than the screen (owner, 2026-10-31 and
 * 2026-11-02).
 */
export function sheetOpenSize(input: SheetOpenSizeInput): SheetOpenSize {
  const { isIos, floating, sizes, hasFooter, bottomInset, topInset, windowHeight } = input;
  // A list with nothing under it pads for the home indicator and runs one
  // inset past the sheet's foot. Before iOS 26 a detent stops at the home
  // indicator and the system adds the inset below it; iOS 26's floating sheet
  // adds nothing, so its detent holds the whole sheet.
  const footerHeight = hasFooter
    ? sizes.footer - (input.footerBleed ?? 0)
    : -(floating ? 1 : 2) * bottomInset;
  const naturalHeight =
    sizes.content > 0
      ? (input.grabber === false ? 0 : IOS_GRABBER_SPACE) +
        sizes.header +
        sizes.content +
        footerHeight +
        (input.footerBleed ? 0 : mobileSpace.sm)
      : 0;
  // The tallest a sheet gets: the system's full-height sheet, which stops
  // short of the status bar.
  const fullHeight = windowHeight - topInset - FULL_SHEET_TOP_GAP;
  const overflows = naturalHeight > fullHeight;
  const resizable =
    (input.scrollable && (isIos || (input.androidResizable ?? overflows))) ||
    (isIos && (input.wide === true || input.folding === true));
  const snapPoints = !resizable
    ? undefined
    : !isIos || overflows
      ? ["100%"]
      : naturalHeight === 0
        ? [Math.round(windowHeight * UNMEASURED_OPEN_SHARE)]
        : input.expandable
          ? [naturalHeight, "100%"]
          : [naturalHeight];
  return { naturalHeight, overflows, resizable, snapPoints };
}
