import { StyleSheet } from "react-native";
import {
  mobileAvatarText,
  mobileElevationExtent,
  mobileRadii,
  mobileRadius,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  mobileTypography,
  type MobileColors,
} from "../../../shared/theme/tokens";

/**
 * Fixed pixel geometry shared by the screen and its stylesheet.
 */
export const ACTION_SEGMENT_PANEL_RADIUS = mobileRadii.card;
export const ACTION_SEGMENT_PANEL_PADDING = 14;
export const ACTION_SEGMENT_OPTION_RADIUS = Math.min(
  ACTION_SEGMENT_PANEL_RADIUS - 4,
  Math.max(8, ACTION_SEGMENT_PANEL_RADIUS - ACTION_SEGMENT_PANEL_PADDING / 2),
);

// Home's shift card geometry (`scheduleScreenStyles`), so the detail matches it.
const HERO_PADDING = mobileSpace.lg;
const HERO_DATE_TILE_RADIUS = mobileRadius.md;
const HERO_CARD_RADIUS = HERO_PADDING + HERO_DATE_TILE_RADIUS;

/**
 * The stylesheet for the shift-detail screen's screen. Split out of the screen file
 * purely for size; this is a move, not a rewrite.
 */
export const createStyles = (mobileColors: MobileColors, isDark = false) =>
  StyleSheet.create({
    // Home's shift card on its white surface (`meHeroCard` with the surface
    // styles): the same corner, padding and soft drop, so the two read as one.
    // In a split's pane the page already pads its top to the list's title,
    // which leaves the shadow room, so the card starts level with that title.
    shiftDetailCardFlush: {
      marginTop: 0,
    },
    shiftDetailCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: HERO_CARD_RADIUS,
      borderCurve: "continuous",
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      // The card is the first thing in the scroll view, whose top edge clips;
      // the token's upward reach is the room its shadow needs.
      marginTop: mobileElevationExtent("card", isDark).top,
      marginBottom: 8,
      padding: HERO_PADDING,
      gap: mobileSpace.lg,
      shadowColor: isDark ? "transparent" : "rgba(15, 23, 42, 0.08)",
      shadowOffset: { width: 0, height: 16 },
      shadowOpacity: 1,
      shadowRadius: 20,
      elevation: 5,
    },
    detailSummaryRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: mobileSpace.md,
    },
    detailSummaryContent: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
      gap: mobileSpace.lg,
    },
    detailHeroHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: mobileSpace.md,
    },
    detailHeroCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.sm,
    },
    detailHeroTitleRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: mobileSpace.sm,
    },
    detailHeroPillRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: mobileSpace.md,
    },
    detailHeroTitle: {
      ...mobileText.heroMetric,
      color: mobileColors.textPrimary,
    },
    detailHeroTitleInline: {
      flexShrink: 1,
      minWidth: 0,
    },
    detailEmployeeName: {
      ...mobileText.rowTitle,
      color: mobileColors.textSubtle,
    },
    // Mirrors the home card's meTypePillStack/meTypePillLabel: the chip kind
    // reads as an eyebrow above the pill, not as the pill's own text.
    detailHeaderJobPillStack: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      gap: 4,
    },
    detailHeaderNameChip: {
      maxWidth: "100%",
    },
    detailHeaderName: {
      textTransform: "none",
      flexShrink: 1,
    },
    detailHeaderJobPillEyebrow: {
      ...mobileText.cardTitle,
      color: mobileColors.textMuted,
    },
    detailInfoStack: {
      width: "100%",
      gap: mobileSpace.md,
    },
    // Parts a two-shift day's header from its shifts, as the Published line's rule does.
    detailHeaderRule: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.borderSubtle,
    },
    // A day of two shifts: its span and hours under "2 shifts".
    detailDaySummary: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    detailActionsRow: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    // Splits the row evenly between the two shared <Button fullWidth> actions.
    detailActionButtonWrap: {
      flex: 1,
    },
    detailActionNotice: {
      gap: mobileSpace.sm,
      alignItems: "flex-start",
    },
    detailActionNoticeText: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    activeRequestDetail: {
      gap: mobileSpace.md,
    },
    detailPublishedFooter: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.borderSubtle,
      paddingTop: mobileSpace.md,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    detailPreviousShiftFooter: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      borderWidth: 1,
      borderColor: mobileColors.borderSubtle,
      borderRadius: mobileRadii.control,
      backgroundColor: "transparent",
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.sm,
    },
    detailPreviousShiftText: {
      flex: 1,
      minWidth: 0,
      ...mobileText.bodyStrong,
      color: mobileColors.textSecondary,
    },
    detailPublishedText: {
      flex: 1,
      minWidth: 0,
      ...mobileText.meta,
      color: mobileColors.textSubtle,
    },
    // Nested inside detailPublishedText, so it inherits that token's size and
    // only needs to move the family up a weight.
    detailPublishedName: {
      fontFamily: mobileTypography.fontFamily.semibold,
      color: mobileColors.textMuted,
    },
    detailPublicationSummary: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    detailInfoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    // A tinted, fill-only tile with a hue per row, so the card scans by colour
    // the way the profile rows do. Its bordered predecessor was dropped when
    // the shared Card lost its icon frame; this one carries no stroke.
    detailIconTile: {
      alignItems: "center",
      justifyContent: "center",
    },
    detailInfoCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    // "Was …" under what a field reads now (item 62).
    detailWasText: {
      ...mobileText.meta,
      color: mobileColors.textSubtle,
    },
    // Under the time row, aligned with its text past the clock glyph.
    detailWasTextIndented: {
      marginLeft: mobileSpace["3xl"],
      marginTop: mobileSpace.xs,
    },
    detailInfoLabel: {
      ...mobileText.label,
      color: mobileColors.textMuted,
    },
    // Home's shift card: the focus area in the row title's size, quieter.
    detailInfoValue: {
      ...mobileText.rowTitle,
      color: mobileColors.textSecondary,
    },
    detailNoteGroups: {
      gap: mobileSpace.sm,
    },
    detailNoteGroup: {
      gap: mobileSpace.xs,
    },
    detailNoteGroupTitle: {
      ...mobileText.bodyStrong,
      color: mobileColors.textSecondary,
    },
    // Home's shift card: the time is the row that stands out.
    detailTimeValue: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    previousShiftSheetDetails: {
      gap: mobileSpace.md,
    },
    previousShiftChangeSummary: {
      gap: mobileSpace.xs,
      paddingBottom: mobileSpace.md,
      marginBottom: mobileSpace.md,
      borderBottomWidth: 1,
      borderBottomColor: mobileColors.borderSubtle,
    },
    previousShiftChangeLabel: {
      ...mobileText.label,
      color: mobileColors.textMuted,
    },
    previousShiftChangeLine: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    previousShiftSegmentList: {
      gap: mobileSpace.sm,
    },
    previousShiftSegment: {
      gap: mobileSpace.xs,
    },
    previousShiftSegmentDivider: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.borderSubtle,
      paddingTop: mobileSpace.md,
    },
    previousShiftSegmentTitle: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    previousShiftSegmentMeta: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    // Home's shift card's date tile.
    detailDateTile: {
      alignSelf: "flex-start",
      flexShrink: 0,
      minWidth: 40,
      borderRadius: HERO_DATE_TILE_RADIUS,
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: mobileColors.border,
      backgroundColor: mobileColors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
    detailDateWeekday: {
      ...mobileText.micro,
      color: mobileColors.textSecondary,
    },
    detailDateDay: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    detailFootnote: {
      ...mobileText.caption,
      color: mobileColors.textSubtle,
      paddingTop: mobileSpace.xs,
    },
    detailJobChip: {
      alignSelf: "flex-start",
      borderRadius: mobileRadius.md,
      borderWidth: 1,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    detailJobPillRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    detailJobChipTextStack: {
      gap: mobileSpace.xs,
    },
    detailJobChipInlineTextRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    detailJobChipEyebrowText: {
      ...mobileText.micro,
    },
    detailJobChipText: {
      ...mobileText.badge,
      textTransform: "uppercase",
    },
    detailJobChipMentoredText: {
      textTransform: "none",
    },
    // The nested variant inherits the value text's metrics; this inline one is
    // a sibling of the label, so it has to state them or it falls back to the
    // system default size and sits off the label's baseline.
    detailJobChipMentoredInlineText: {
      ...mobileTextWeighted("badge", "medium"),
      textTransform: "none",
    },
    detailJobChipValueText: {
      ...mobileTextWeighted("badge", "semibold"),
    },
    mentoredPill: {
      alignSelf: "flex-start",
      borderRadius: mobileRadius.md,
      borderWidth: 1,
      borderColor: mobileColors.borderSubtle,
      backgroundColor: mobileColors.surfaceSecondary,
      minHeight: 28,
      justifyContent: "center",
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    mentoredPillText: {
      ...mobileText.badge,
      color: mobileColors.textSecondary,
    },
    sectionBlock: {
      gap: 12,
    },
    shiftmatesList: {
      gap: 0,
    },
    shiftmateSegmentGroups: {
      gap: 24,
    },
    shiftmateSegmentGroup: {
      gap: mobileSpace.sm,
    },
    shiftmateSegmentHeader: {
      paddingBottom: mobileSpace.xs,
    },
    shiftmateSegmentHeaderCopy: {
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    shiftmateSegmentTitleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    shiftmateSegmentTitleMeta: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    shiftmateSegmentFocusArea: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
    shiftmateSegmentTitle: {
      flexShrink: 1,
      minWidth: 0,
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    shiftmateSegmentTime: {
      flexShrink: 0,
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textMuted,
    },
    shiftmateRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 0,
      paddingVertical: mobileSpace.md,
    },
    shiftmateRowBorder: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.borderSubtle,
    },
    shiftmateAvatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    shiftmateAvatarText: {
      ...mobileAvatarText(42),
    },
    shiftmateContent: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    shiftmateHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.md,
    },
    shiftmateHeaderStacked: {
      flexDirection: "column",
      alignItems: "stretch",
      gap: mobileSpace.xs,
    },
    shiftmateName: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
      flex: 1,
    },
    shiftmateChipRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      flexWrap: "wrap",
      gap: 8,
    },
    shiftmateChipRowStacked: {
      justifyContent: "flex-start",
    },
    shiftmateMeta: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textMuted,
    },
    sectionTitle: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    modalContent: {
      gap: mobileSpace.lg,
    },
    subsection: {
      gap: mobileSpace.md,
    },
    subsectionLabel: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    subsectionBody: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    modalInlinePanel: {
      gap: 12,
      padding: 16,
      borderRadius: mobileRadii.card,
      borderWidth: 1,
      borderColor: mobileColors.cardBorder,
      backgroundColor: mobileColors.surface,
    },
    actionSegmentPanel: {
      gap: mobileSpace.md,
      padding: ACTION_SEGMENT_PANEL_PADDING,
      borderRadius: ACTION_SEGMENT_PANEL_RADIUS,
      borderWidth: 1,
      borderColor: mobileColors.brandBorder,
      backgroundColor: mobileColors.brandSoft,
    },
    actionSegmentOptions: {
      gap: 8,
    },
    swapSummaryList: {
      gap: mobileSpace.md,
    },
    // White on the sheet's grouped gray, as every card in a sheet is; the
    // secondary gray sat 1.01:1 against it and the card all but vanished.
    swapSummaryCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: 12,
      gap: mobileSpace.sm,
      borderWidth: 1,
      borderColor: mobileColors.cardBorder,
    },
    swapSummaryLabel: {
      // Sentence case, not all caps: a shouted label competes with the card
      // title above it, and reads as chrome rather than as a heading.
      ...mobileText.label,
      color: mobileColors.textSubtle,
    },
    swapSummaryTitle: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    swapSummaryDate: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textMuted,
    },
    swapSummaryNote: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textMuted,
    },
    swapSummaryMeta: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textSecondary,
    },
    coverageOptionList: {
      gap: mobileSpace.md,
    },
    coverageOptionCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: 1,
      borderColor: mobileColors.cardBorder,
      padding: 16,
      gap: 8,
      position: "relative",
    },
    coverageOptionCardDanger: {
      borderColor: mobileColors.dangerBorder,
      backgroundColor: mobileColors.dangerSoft,
    },
    coverageOptionCardActive: {
      borderColor: mobileColors.brandBorder,
      backgroundColor: mobileColors.brandSoft,
    },
    coverageOptionCardActiveDanger: {
      borderColor: mobileColors.dangerText,
    },
    coverageOptionCardDisabled: {
      opacity: 0.5,
    },
    coverageOptionTitle: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    coverageOptionTitleWithCheck: {
      paddingRight: mobileSpace["3xl"],
    },
    coverageOptionTitleDanger: {
      color: mobileColors.dangerText,
    },
    coverageOptionBody: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    coverageOptionCheckmark: {
      position: "absolute",
      top: 12,
      right: 12,
      width: 20,
      height: 20,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: mobileColors.brand,
    },
    coverageOptionCheckmarkDanger: {
      backgroundColor: mobileColors.dangerText,
    },
    coverageNotice: {
      ...mobileText.body,
      color: mobileColors.warningText,
    },
    selectorChip: {
      borderRadius: mobileRadii.pill,
      minHeight: 44,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.md,
      backgroundColor: mobileColors.surfaceSecondary,
    },
    selectorSegment: {
      minHeight: 56,
      borderRadius: ACTION_SEGMENT_OPTION_RADIUS,
      backgroundColor: mobileColors.surfaceSecondary,
      borderWidth: 1,
      borderColor: mobileColors.brandBorder,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.md,
      justifyContent: "center",
    },
    selectorChipDisabled: {
      opacity: 0.5,
    },
    selectorSegmentDisabled: {
      backgroundColor: mobileColors.surfaceMuted,
      borderColor: mobileColors.borderSubtle,
    },
    selectorChipActive: {
      backgroundColor: mobileColors.brandSoft,
      borderWidth: 1,
      borderColor: mobileColors.brandBorder,
    },
    selectorSegmentActive: {
      backgroundColor: mobileColors.surface,
      borderColor: mobileColors.brand,
      shadowColor: mobileColors.shadow,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 1,
      shadowRadius: 10,
      elevation: 2,
    },
    selectorSegmentContent: {
      width: "100%",
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    selectorChipText: {
      ...mobileText.bodyStrong,
      color: mobileColors.textSecondary,
    },
    selectorSegmentText: {
      flex: 1,
      minWidth: 0,
    },
    selectorSegmentTextDisabled: {
      color: mobileColors.textSubtle,
    },
    selectorChipTextActive: {
      color: mobileColors.brand,
    },
    selectorSegmentCheckmark: {
      width: 22,
      height: 22,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: mobileColors.brand,
    },
    swapDateFilteredList: {
      gap: 12,
    },
    swapWeekNav: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    swapWeekRangeLabel: {
      ...mobileTextWeighted("rowTitle", "bold"),
      color: mobileColors.textPrimary,
      flex: 1,
      textAlign: "center",
    },
    swapDateGrid: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: mobileSpace.sm,
    },
    swapDateColumn: {
      flex: 1,
      minWidth: 0,
      alignItems: "stretch",
      gap: mobileSpace.xs,
    },
    swapDateColumnDisabled: {
      opacity: 0.5,
    },
    swapDateChip: {
      minHeight: 56,
      borderRadius: mobileRadii.control,
      borderWidth: 1,
      borderColor: mobileColors.borderSubtle,
      backgroundColor: mobileColors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: mobileSpace.xs,
      paddingHorizontal: 4,
      paddingVertical: 8,
    },
    swapDateChipActive: {
      borderColor: mobileColors.brandBorder,
      backgroundColor: mobileColors.brandSoft,
    },
    swapDateChipWeekday: {
      ...mobileText.micro,
      color: mobileColors.textSubtle,
      textTransform: "uppercase",
    },
    swapDateChipDay: {
      ...mobileTextWeighted("title", "bold"),
      color: mobileColors.textPrimary,
    },
    swapDateChipTextActive: {
      color: mobileColors.brand,
    },
    swapDateCount: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: mobileSpace.xs,
    },
    swapDateCountText: {
      ...mobileText.micro,
      color: mobileColors.textMuted,
    },
    swapDateCountTextActive: {
      color: mobileColors.brand,
    },
    // One list: rows sit edge to edge in the panel, parted by hairlines.
    swapOptions: {
      marginHorizontal: -16,
    },
    swapOptionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    swapOptionRowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    swapOptionRowActive: {
      backgroundColor: mobileColors.brandSoft,
    },
    swapOptionCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    swapOptionName: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    swapOptionShift: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    swapOptionArea: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
  });
