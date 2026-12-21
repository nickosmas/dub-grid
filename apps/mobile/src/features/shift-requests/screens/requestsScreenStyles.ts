import { StyleSheet } from "react-native";
import { PAST_REQUESTS_PILL_CLEARANCE } from "../components/RequestListSection";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import {
  mobilePillOverflow,
  mobileElevation,
  mobileRadii,
  mobileRadius,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/**
 * The requests screen's stylesheet, split out of `RequestsScreen.tsx` for size.
 */
export const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.md,
    },
    pastRequestsClearance: {
      height: PAST_REQUESTS_PILL_CLEARANCE,
    },
    groupItems: {
      gap: mobileSpace.md,
    },
    // A See all page's count and order, and its "Showing 25 of 1,240".
    seeAllSummary: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
    },
    paneSearch: {
      paddingBottom: mobileSpace.md,
    },
    // One inset grouped card per request: the details, the shift and the
    // actions are rows of the same card, never a box inside it.
    requestCard: IS_NATIVE_LIST
      ? {
          backgroundColor: mobileColors.surface,
          borderRadius: mobileRadii.card,
          // Dark mode keeps a hairline, where the page and the card are close.
          borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
          borderColor: mobileColors.borderSubtle,
          overflow: "hidden",
        }
      : {
          backgroundColor: mobileColors.surface,
          borderRadius: mobileRadii.card,
          borderWidth: 1,
          borderColor: mobileColors.cardBorder,
          overflow: "hidden",
          ...mobileElevation("card", isDark),
        },
    // Split on an iPhone Duo, a section's requests are rows of one inset
    // grouped list, as Mail lists mail; the picked row turns gray.
    rowGroup: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.borderSubtle,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      marginLeft: mobileSpace.lg,
      backgroundColor: mobileColors.borderSubtle,
    },
    requestRow: {
      gap: mobileSpace.xs,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    requestRowSelected: splitSelectedRowStyle(mobileColors, {
      horizontal: mobileSpace.lg,
      vertical: mobileSpace.md,
    }),
    rowShiftText: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    detailPage: {
      gap: mobileSpace.lg,
    },
    emptyPane: {
      flex: 1,
    },
    // A ticket card: who asked, the shift as a ticket and the buttons, each
    // separated by space rather than a hairline.
    ticketCard: {
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md + mobileSpace.xs,
    },
    requestCardPressed: {
      opacity: 0.7,
    },
    // The one a link opened: the gray of a picked row.
    requestCardHighlighted: {
      backgroundColor: mobileColors.selectedRowBg,
    },
    cardHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
    },
    cardHeaderStacked: {
      flexDirection: "column",
      alignItems: "flex-start",
      gap: mobileSpace.sm,
    },
    requestTitle: {
      ...mobileText.cardTitle,
      flex: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
    requestTitleStacked: {
      flex: 0,
      alignSelf: "stretch",
    },
    // Centred on the seam between the two panels; the surface-coloured ring
    // lifts the disc off both.
    swapSeam: {
      height: mobileSpace.xs,
      alignItems: "center",
      justifyContent: "center",
      overflow: "visible",
      zIndex: 1,
    },
    // A true circle: React Native sizes the box with its border inside it.
    swapArrow: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 3,
      borderColor: mobileColors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    // On the page, the disc's ring is the page itself.
    swapArrowOnPage: {
      borderColor: mobileColors.background,
    },
    detailStack: {
      gap: mobileSpace.md,
    },
    // A tinted fill without an outline.
    statusChip: {
      ...mobilePillOverflow.displayContainer,
      borderRadius: mobileRadii.pill,
      backgroundColor: mobileColors.surfaceSecondary,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
      alignSelf: "flex-start",
    },
    statusChipText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
      color: mobileColors.textSecondary,
      includeFontPadding: false,
    },
    metaText: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    awaitingNote: {
      ...mobileText.meta,
      color: mobileColors.warningText,
    },
    managerNote: {
      gap: mobileSpace.xs,
      padding: mobileSpace.md,
      borderRadius: mobileRadii.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: mobileColors.border,
    },
    managerNoteHeading: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
    },
    managerNoteText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    // A tinted fill with no outline, as Home draws the same tag.
    jobPill: {
      ...mobilePillOverflow.displayContainer,
      alignSelf: "flex-start",
      borderRadius: mobileRadius.md,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.sm,
    },
    jobPillCompact: {
      borderRadius: mobileRadius.md,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
    jobPillTextStack: {
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    jobPillInlineTextRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 4,
      minWidth: 0,
    },
    // Nothing a person reads sits under 13pt, so every pill line takes `meta`.
    jobPillEyebrowText: {
      ...mobileText.meta,
      includeFontPadding: false,
    },
    jobPillText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
      includeFontPadding: false,
    },
    // The nested variant inherits the value text's metrics; this inline one is
    // a sibling of the label, so it has to state them or it falls back to the
    // system default size and sits off the label's baseline.
    jobPillMentoredInlineText: {
      ...mobileTextWeighted("meta", "medium"),
      includeFontPadding: false,
    },
    jobPillValueText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
      includeFontPadding: false,
    },
    mentoredPill: {
      ...mobilePillOverflow.displayContainer,
      alignSelf: "flex-start",
      borderRadius: mobileRadius.md,
      backgroundColor: mobileColors.surfaceSecondary,
      minHeight: 28,
      justifyContent: "center",
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    mentoredPillText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
      color: mobileColors.textSecondary,
      includeFontPadding: false,
    },
  });
