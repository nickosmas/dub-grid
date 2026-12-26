import { StyleSheet } from "react-native";
import { REQUEST_LIST_FACE_SIZE } from "../components/RequestListRow";
import { PAST_REQUESTS_PILL_CLEARANCE } from "../components/RequestListSection";
import { getScreenGutter } from "../../../shared/components/screen-layout";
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
    // A See all page's count and order, and its "Showing 25 of 1,240".
    seeAllSummary: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    paneSearch: {
      paddingBottom: mobileSpace.md,
    },
    outcomeSwitch: {
      paddingBottom: mobileSpace.sm,
    },
    // A long list runs straight on the page, edge to edge (owner, 2026-12-21).
    plainRows: {
      marginHorizontal: -getScreenGutter(),
    },
    plainDivider: {
      height: StyleSheet.hairlineWidth,
      marginLeft: getScreenGutter(),
      backgroundColor: mobileColors.border,
    },
    plainDividerPastFace: {
      marginLeft: getScreenGutter() + REQUEST_LIST_FACE_SIZE + mobileSpace.md,
    },
    detailPage: {
      gap: mobileSpace.lg,
    },
    // A finished request's receipt, on the Duo's pane or its own page.
    receiptCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.borderSubtle,
      padding: mobileSpace.lg,
      ...mobileElevation("card", isDark),
    },
    emptyPane: {
      flex: 1,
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
