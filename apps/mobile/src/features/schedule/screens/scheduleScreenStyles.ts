import { ICON_CONTROL_SIZE } from "../../../shared/components/icon-control-style";
import { StyleSheet } from "react-native";
import {
  mobileOnAccent,
  mobilePillOverflow,
  mobileAvatarText,
  mobileElevation,
  mobileElevationExtent,
  mobileMotion,
  mobileRadii,
  mobileRadius,
  mobileSpacing,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { HERO_INVERSE_CHIP_BORDER, HERO_INVERSE_CHIP_FILL } from "../lib/heroCardTheme";
import { SCHEDULE_DATE_TILE_MIN_WIDTH } from "../components/ScheduleDateTile";

/**
 * Fixed pixel geometry shared by the screen and its stylesheet.
 */

const PRESSABLE_INSET = mobileSpace.sm;

/** A rounded press highlight that reaches past the content on both sides. */
/** How far a picked day stands in from the week card's edges, the same on every side. */
const UPCOMING_SPLIT_INSET = mobileSpace.sm;
/** Concentric with the card's corners at that inset. */
const UPCOMING_SPLIT_ROW_RADIUS = mobileRadii.card - UPCOMING_SPLIT_INSET;

const pressableBleed = {
  borderRadius: mobileRadii.control,
  marginHorizontal: -PRESSABLE_INSET,
  overflow: "hidden" as const,
  paddingHorizontal: PRESSABLE_INSET,
};

export const OPEN_SHIFT_CARD_MIN_HEIGHT = 180;
/**
 * The hero's collaborator stack: each avatar sits in a frame painted the
 * block's own navy, and the frame is exactly the avatar plus the ring, so
 * where frames overlap the ring reads as a clean cut-out of the neighbour.
 * The old 42pt frame held a 38pt avatar behind 4pt of padding, which left
 * 34pt of room: every avatar spilled out of its own ring off-centre and the
 * cut-outs became uneven crescents.
 */
export const ME_HERO_AVATAR_SIZE = 38;
export const ME_HERO_AVATAR_RING = 3;
export const ME_HERO_AVATAR_FRAME_SIZE = ME_HERO_AVATAR_SIZE + ME_HERO_AVATAR_RING * 2;
export const ME_HERO_AVATAR_FRAME_OVERLAP = -12;
// The hero's corners curve around the same centres as the date tile's: card
// radius = padding + tile radius. The Working with block shares the tile's
// radius, so when it is last it sits on the padding with no margin below.
// All of them take iOS's continuous corner curve (Android draws round ones).
const ME_HERO_PADDING = mobileSpace.lg;
const ME_HERO_DATE_TILE_RADIUS = mobileRadius.md;
const ME_HERO_CARD_RADIUS = ME_HERO_PADDING + ME_HERO_DATE_TILE_RADIUS;
/**
 * Height of every control in the header row — the week chevrons, Today and the
 * alerts bell. One constant because they sit side by side and read as one set:
 * Today had drifted to 36 against the icon buttons' 44, which showed up as a
 * short pill between two taller circles.
 */
export const HEADER_CONTROL_HEIGHT = 44;
// Fallback single-row height, used until the real row is measured. Matches
// monthCalendarDaySlot's minHeight in styles below.
export const WEEK_STRIP_ROW_HEIGHT = 50;
const DRAG_HANDLE_BAR_WIDTH = 80;
const DRAG_HANDLE_BAR_HEIGHT = 5;
const DRAG_HANDLE_RULE_HEIGHT = 1;
// Fixed size for the circular date highlight, shared by every week/month row.
export const DATE_HIGHLIGHT_SIZE = 36;
// The worked-day dot sits in its own space under the date circle, never on its
// edge, so the circle and the dot read as two marks.
const DATE_DOT_SIZE = 5;
const DATE_DOT_GAP = 4;
const DATE_SLOT_INSET =
  (WEEK_STRIP_ROW_HEIGHT - DATE_HIGHLIGHT_SIZE - DATE_DOT_GAP - DATE_DOT_SIZE) / 2;
// Matches monthCalendarWeek/monthCalendarWeeks gap in styles below.
export const MONTH_GRID_ROW_GAP = 6;

/**
 * The stylesheet for the schedule screen's screen. Split out of the screen file
 * purely for size; this is a move, not a rewrite.
 */
const TIMELINE_RAIL_WIDTH = 2;
const TIMELINE_DOT_SIZE = 12;
const TEAM_MEMBER_AVATAR_SIZE = 48;
const TEAM_MEMBER_ROW_GAP = 16;

/**
 * A group's header: the platforms' prominent 17pt semibold on device, the
 * larger drawn heading on the web build.
 */
const meGroupTitle = IS_NATIVE_LIST ? mobileText.cardTitle : mobileTextWeighted("title", "bold");

export const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    // The day pane with a shift pushed over it on the open iPhone Duo.
    splitDetail: {
      flex: 1,
    },
    splitDetailCovered: {
      opacity: 0,
    },
    stickyControlsSection: {
      gap: 16,
    },
    mePage: {
      gap: mobileSpace["2xl"],
      paddingTop: 8,
    },
    // The staff Home's glass header, with the page's section gap below it.
    homeGlassHeader: {
      marginBottom: mobileSpacing.sectionGap,
    },
    // Open on the iPhone Duo, the week's hours over its list.
    duoWeekFigure: {
      marginBottom: mobileSpace.sm,
    },
    mePageEmpty: {
      justifyContent: "center",
      paddingTop: 0,
    },
    meWeekHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: mobileSpace.md,
    },
    // The page's one headline and the line under it, set close.
    meWeekHeading: {
      flex: 1,
      minWidth: 0,
    },
    meWeekHeaderActions: {
      alignItems: "flex-end",
      gap: mobileSpace.xs,
    },
    meWeekNavigatorTitleSlot: {
      minHeight: mobileText.display.lineHeight,
      justifyContent: "flex-end",
    },
    meWeekNavigatorTitle: {
      ...mobileText.display,
      color: mobileColors.textPrimary,
    },
    meWeekNavigatorRangeLabel: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    meWeekNavigatorRangeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    meWeekNavigatorActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      flexShrink: 0,
    },
    // The shadow lives on this view and the clip on the one inside: iOS clips
    // a view's own shadow when it also clips its children, which is why the
    // hero's blue glow never rendered there.
    // The glow sits below the card: its blur reaches only a few points above
    // the top edge, inside the gap under the header. At 28 blur and 14 down it
    // reached past that gap, and the top of the scrolling area cut it in a
    // straight line across the page's wash.
    meHeroCard: {
      position: "relative",
      borderRadius: ME_HERO_CARD_RADIUS,
      borderCurve: "continuous",
      shadowOffset: {
        width: 0,
        height: 16,
      },
      shadowOpacity: 1,
      shadowRadius: 20,
      elevation: 5,
    },
    meHeroCardClip: {
      overflow: "hidden",
      borderRadius: ME_HERO_CARD_RADIUS,
      borderCurve: "continuous",
      paddingHorizontal: ME_HERO_PADDING,
      paddingVertical: ME_HERO_PADDING,
    },
    meHeroCardPressed: {
      opacity: 0.94,
    },
    meHeroContent: {
      gap: 16,
    },
    meHeroHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    meHeroHeaderCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.sm,
    },
    meHeroBadge: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    meHeroBadgeRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    meHeroBadgeDot: {
      width: 9,
      height: 9,
      borderRadius: 4.5,
    },
    meHeroBadgeDotActive: {
      backgroundColor: "#86EFAC",
    },
    meHeroBadgeDotScheduled: {
      backgroundColor: "#BFDBFE",
    },
    // A light neutral like its green and blue siblings: the hero is the same
    // deep blue in every status, where `textMuted` grey all but disappeared.
    meHeroBadgeDotMuted: {
      backgroundColor: "#CBD5E1",
    },
    meHeroBadgeText: {
      ...mobileText.label,
      color: mobileColors.textInverse,
      textTransform: "uppercase",
    },
    // Compact beside the title (owner, 2026-12-01); the detail's tile matches.
    meHeroDateTile: {
      minWidth: 40,
      borderRadius: ME_HERO_DATE_TILE_RADIUS,
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: mobileOnAccent.hairline,
      backgroundColor: mobileOnAccent.fill,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
    meHeroDateWeekday: {
      ...mobileText.micro,
      color: mobileOnAccent.tertiary,
    },
    meHeroDateDay: {
      ...mobileText.sectionTitle,
      color: mobileColors.textInverse,
    },
    meHeroTitle: {
      flexShrink: 1,
      minWidth: 0,
      ...mobileText.heroMetric,
      color: mobileColors.textInverse,
    },
    meHeroTitleBadgeSlot: {
      // Hangs a split-shift or change pill from the hero title's baseline.
      // `flex-end` alone lands on the line box, a descender below the text.
      alignSelf: "flex-end",
      marginBottom: mobileSpace.sm,
    },
    // A two-shift day: "2 shifts" heads the card, a rule under it, then each
    // shift under its own name, as in Shift detail.
    meHeroDayRule: {
      borderTopWidth: 1,
      borderTopColor: mobileOnAccent.hairline,
    },
    meHeroShiftTitle: {
      flexShrink: 1,
      minWidth: 0,
      ...mobileText.screenTitle,
      color: mobileColors.textInverse,
    },
    meHeroDaySummary: {
      ...mobileText.body,
      color: mobileOnAccent.secondary,
    },
    meHeroShiftGroup: {
      gap: mobileSpace.sm,
    },
    meHeroTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: mobileSpace.sm,
    },
    meHeroAreaLabel: {
      ...mobileText.rowTitle,
      color: mobileOnAccent.secondary,
    },
    meHeroAreaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    meHeroNotesRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.sm,
    },
    // Centres the 20pt icon on the names' first line, as the focus-area row does.
    meHeroNotesIcon: {
      marginTop: Math.max(((mobileText.rowTitle.lineHeight ?? 20) - 20) / 2, 0),
    },
    meHeroNotesList: {
      flex: 1,
      minWidth: 0,
    },
    meHeroContextGroup: {
      gap: 8,
    },
    previousShiftRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      minWidth: 0,
    },
    previousShiftText: {
      flex: 1,
      minWidth: 0,
      ...mobileText.meta,
      color: mobileColors.textSubtle,
    },
    previousShiftTextInverse: {
      color: mobileOnAccent.secondary,
    },
    meHeroRoleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.md,
    },
    meTypePillStack: {
      alignSelf: "flex-start",
      gap: 4,
    },
    meTypePillLabel: {
      ...mobileText.rowTitle,
      color: mobileColors.textMuted,
    },
    // Size steps only: the family stays the base label's.
    meTypePillLabelRow: {
      fontSize: mobileText.cardTitle.fontSize,
      lineHeight: mobileText.cardTitle.lineHeight,
    },
    meTypePillLabelHero: {
      fontSize: mobileText.heroMetric.fontSize,
      lineHeight: mobileText.heroMetric.lineHeight,
    },
    meTypePillLabelInverse: {
      color: mobileOnAccent.secondary,
    },
    meHeroScheduleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: mobileSpace.md,
    },
    meHeroTimeRow: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      gap: mobileSpace.sm,
      minWidth: 0,
    },
    meHeroTimeText: {
      ...mobileText.sectionTitle,
      color: mobileColors.textInverse,
      flexShrink: 1,
    },
    meHeroProgressLabel: {
      ...mobileText.rowTitle,
      color: mobileOnAccent.secondary,
      flexShrink: 0,
    },
    meHeroProgressTrack: {
      height: 7,
      borderRadius: 999,
      backgroundColor: "rgba(15, 23, 42, 0.24)",
      overflow: "hidden",
    },
    meHeroProgressFill: {
      height: "100%",
      borderRadius: 999,
      backgroundColor: "#42E878",
    },
    meHeroCollaborators: {
      borderRadius: ME_HERO_DATE_TILE_RADIUS,
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: mobileOnAccent.hairline,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.sm,
      marginTop: mobileSpace.sm,
      marginBottom: mobileSpace.sm,
    },
    meHeroCollaboratorsLast: {
      marginBottom: ME_HERO_CARD_RADIUS - ME_HERO_DATE_TILE_RADIUS - ME_HERO_PADDING,
    },
    meHeroCollaboratorLabelRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    meHeroCollaboratorLabel: {
      ...mobileText.rowTitle,
      color: mobileOnAccent.secondary,
      flexShrink: 1,
    },
    meHeroAvatarStack: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
    },
    meHeroCollaboratorAvatarFrame: {
      width: ME_HERO_AVATAR_FRAME_SIZE,
      height: ME_HERO_AVATAR_FRAME_SIZE,
      borderRadius: ME_HERO_AVATAR_FRAME_SIZE / 2,
      padding: ME_HERO_AVATAR_RING,
    },
    meHeroCollaboratorAvatarFrameOverlap: {
      marginLeft: ME_HERO_AVATAR_FRAME_OVERLAP,
    },
    meHeroCollaboratorAvatar: {
      width: ME_HERO_AVATAR_SIZE,
      height: ME_HERO_AVATAR_SIZE,
      borderRadius: ME_HERO_AVATAR_SIZE / 2,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    meHeroCollaboratorAvatarText: {
      ...mobileAvatarText(ME_HERO_AVATAR_SIZE),
    },
    // A pale disc reads on the light navy block, but the same grey vanished
    // against the dark theme's deeper navy, so dark mode lightens the block
    // like the hero's other chips instead.
    meHeroCollaboratorOverflow: {
      width: ME_HERO_AVATAR_SIZE,
      height: ME_HERO_AVATAR_SIZE,
      borderRadius: ME_HERO_AVATAR_SIZE / 2,
      borderWidth: 1,
      borderColor: isDark ? HERO_INVERSE_CHIP_BORDER : mobileColors.borderSubtle,
      backgroundColor: isDark ? HERO_INVERSE_CHIP_FILL : mobileColors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    meHeroCollaboratorOverflowText: {
      ...mobileText.bodyStrong,
      color: isDark ? mobileColors.textInverse : mobileColors.textMuted,
    },
    meSectionBlock: {
      gap: 12,
    },
    upcomingSectionBlock: {
      gap: mobileSpace.lg,
    },
    upcomingSectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.md,
      paddingHorizontal: IS_NATIVE_LIST ? mobileSpace.lg : 0,
    },
    upcomingSectionTitle: {
      ...meGroupTitle,
      flex: 1,
      color: mobileColors.textPrimary,
    },
    // The week's hours as the header's trailing detail, plain text the way a
    // grouped list puts a count beside its header.
    upcomingHoursText: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    upcomingShiftsCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      paddingHorizontal: 20,
    },
    upcomingDateGroup: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: mobileSpace.lg,
      marginHorizontal: -20,
      paddingHorizontal: 20,
    },
    // Home's week beside the day on an open iPhone Duo: compact rows, the
    // picked day a gray row of its own inside the card's padding.
    upcomingDateGroupPicked: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: mobileColors.selectedRowBg,
      borderRadius: UPCOMING_SPLIT_ROW_RADIUS,
      borderCurve: "continuous",
    },
    upcomingShiftsCardSplit: {
      paddingHorizontal: UPCOMING_SPLIT_INSET,
      paddingVertical: UPCOMING_SPLIT_INSET,
    },
    upcomingDateGroupSplit: {
      alignItems: "center",
      marginHorizontal: 0,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.md,
    },
    upcomingDateColumnSplit: {
      minWidth: 44,
      paddingVertical: 0,
    },
    upcomingUnscheduledRowSplit: {
      minHeight: 0,
      paddingVertical: 0,
    },
    upcomingShiftRowSplit: {
      minHeight: 0,
      marginVertical: 0,
      marginLeft: 0,
      marginRight: 0,
      paddingHorizontal: 0,
      paddingVertical: mobileSpace.xs,
    },
    // Calendar's hairlines on the open iPhone Duo's month: under the weekdays
    // and between weeks, the days' width.
    calendarLineUnder: {
      borderBottomWidth: 1,
      borderBottomColor: mobileColors.border,
    },
    calendarLineOver: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.border,
    },
    upcomingShiftCopySplit: {
      gap: mobileSpace.xs,
    },
    upcomingDaySeparatorSplit: {
      left: mobileSpace.sm,
      right: mobileSpace.sm,
    },
    upcomingDateColumn: {
      // minWidth, not width: at a raised OS text size the weekday and day
      // labels grow, and a hard width clips them instead of letting the column
      // take the room.
      minWidth: SCHEDULE_DATE_TILE_MIN_WIDTH,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: mobileSpace.lg,
    },
    upcomingDateShiftStack: {
      flex: 1,
      minWidth: 0,
    },
    // Rows and card surfaces that navigate take the same rounded highlight
    // as every other pressable row: it bleeds past the content by the inset
    // and gives it back as padding, so the text stays where it was.
    // The tap area is inset the same 8 from the dividers, the date tile and
    // the card's edge (the card pads 20, the tile's gap is 16), and pads its
    // content the same 12 on every side, so its press highlight sits evenly.
    upcomingShiftRow: {
      minHeight: 116,
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.lg,
      marginVertical: mobileSpace.sm,
      marginLeft: -mobileSpace.sm,
      marginRight: -mobileSpace.md,
      padding: mobileSpace.md,
      borderRadius: mobileRadii.control,
      overflow: "hidden",
    },
    upcomingUnscheduledRow: {
      minHeight: 132,
      justifyContent: "center",
      gap: 4,
      paddingVertical: mobileSpace.lg,
    },
    upcomingWhatChanged: {
      alignSelf: "stretch",
      marginTop: mobileSpace.sm,
    },
    upcomingDeletedHistoryRow: {
      paddingVertical: mobileSpace.md,
    },
    upcomingUnscheduledTitle: {
      ...mobileTextWeighted("cardTitle", "bold"),
      color: mobileColors.textSecondary,
    },
    // Above every day but the first, inset to the card's content on both
    // sides as a grouped list's separators are. Laid over the day's top edge,
    // since the day itself bleeds to the card's edges for today's tint.
    upcomingDaySeparator: {
      position: "absolute",
      top: 0,
      left: 20,
      right: 20,
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    // Between shifts on one day: the same hairline, starting at the shift's
    // text rather than under the date tile.
    upcomingShiftDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    upcomingShiftRowToday: {
      backgroundColor: mobileColors.brandSoft,
    },
    upcomingShiftRowTodayFirst: {
      borderTopLeftRadius: mobileRadii.card,
      borderTopRightRadius: mobileRadii.card,
    },
    upcomingShiftRowTodayLast: {
      borderBottomLeftRadius: mobileRadii.card,
      borderBottomRightRadius: mobileRadii.card,
    },
    upcomingShiftCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.sm,
    },
    // Title over time, not beside it. Tighter than `upcomingShiftCopy`'s gap so
    // the two read as one heading block, with the focus area and type pill
    // spaced further below.
    upcomingShiftHeading: {
      gap: 4,
    },
    upcomingShiftTitleMeta: {
      flex: 1,
      minWidth: 0,
      alignItems: "center",
      flexDirection: "row",
      gap: 8,
    },
    upcomingShiftTitle: {
      flexShrink: 1,
      minWidth: 0,
      ...mobileTextWeighted("cardTitle", "bold"),
      color: mobileColors.textPrimary,
    },
    // Regular weight so the focus area reads as detail under the bold shift
    // name rather than as a second heading, as it does on the Requests card.
    upcomingShiftArea: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    upcomingShiftTime: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    // Smaller and lighter than upcomingShiftTitle (17px) — the time is
    // secondary to the shift name, not competing with it for attention.
    upcomingShiftTimeText: {
      ...mobileText.meta,
      color: mobileColors.textSubtle,
    },
    meSectionHeader: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      gap: 12,
    },
    meSectionHeaderCopy: {
      flex: 1,
      gap: 4,
    },
    meSectionTitle: {
      ...meGroupTitle,
      color: mobileColors.textPrimary,
    },
    // A grouped list's header starts on the rows' text line, not the card edge.
    meGroupHeading: {
      paddingHorizontal: IS_NATIVE_LIST ? mobileSpace.lg : 0,
    },
    meSectionLink: {
      ...mobileText.bodyStrong,
      color: mobileColors.brand,
    },
    scheduleRowDate: {
      ...mobileText.bodyStrong,
      color: mobileColors.textMuted,
    },
    scheduleRowTitle: {
      ...mobileTextWeighted("cardTitle", "bold"),
      color: mobileColors.textPrimary,
    },
    scheduleRowTitleWithBadge: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    scheduleRowMeta: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    scheduleRowContext: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    scheduleRowContextStack: {
      gap: 8,
    },
    scheduleRowTime: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    scheduleRowTimeText: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    // A horizontal ScrollView clips to its bounds, so the card shadow needs
    // the token's own reach below the last card or it ends in a hard line.
    // Runs to the screen's edges and starts its first card on the page's
    // gutter, so the cards scroll out from under the edge like the App
    // Store's shelves. The cards are flat, so no room is kept for a shadow.
    openShiftCarousel: {
      marginHorizontal: -getScreenGutter(),
    },
    openShiftCarouselContent: {
      gap: mobileSpace.md,
      paddingHorizontal: getScreenGutter(),
    },
    openShiftDateCard: {
      width: 320,
      gap: 12,
    },
    // Inset from the card below it the way a grouped list's section title
    // is, so the date sits over the card's content rather than on its edge.
    openShiftDateHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: mobileSpace.lg,
    },
    // Grows to the carousel's tallest day, so every card is one height and
    // each Claim row sits on the same line.
    openShiftDateCardItems: {
      flexGrow: 1,
      gap: mobileSpace.md,
    },
    // The day sheet sits on the grouped gray, so its cards are the same flat
    // white cards as the page's.
    openShiftSheetList: {
      gap: mobileSpace.md,
    },
    openShiftCard: {
      flexGrow: 1,
      minHeight: OPEN_SHIFT_CARD_MIN_HEIGHT,
      gap: 12,
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      padding: mobileSpace.lg,
    },
    // The card's action rows supply its bottom edge, and the card clips the
    // last row's press highlight to its corners.
    cardWithActionRows: {
      paddingBottom: 0,
      overflow: "hidden",
    },
    // Sinks a card's action rows to its foot when the card is taller than its
    // content, as the carousel's equal-height cards are.
    cardActionRowsFoot: {
      marginTop: "auto",
    },
    openShiftCardSurface: {
      gap: 12,
      ...pressableBleed,
      marginVertical: -PRESSABLE_INSET,
      paddingVertical: PRESSABLE_INSET,
    },
    openShiftSplitPanel: {
      gap: mobileSpace.md,
    },
    requestList: {
      gap: mobileSpace.md,
    },
    requestCard: {
      gap: mobileSpace.md,
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      padding: mobileSpace.lg,
    },
    requestHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    requestHeaderCopy: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    requestAvatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    requestAvatarText: {
      ...mobileAvatarText(42),
    },
    requestHeaderText: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    requestHeaderTextStack: {
      flex: 1,
      gap: mobileSpace.xs,
    },
    requestHeaderSubtext: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
    },
    requestDateText: {
      ...mobileText.bodyStrong,
      color: mobileColors.textMuted,
    },
    // A tinted fill with no outline, as the platforms draw a status capsule.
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
    jobPillEyebrowText: {
      ...mobileText.meta,
    },
    // The ramp floors at 13pt, the smallest a capsule's words may be.
    jobPillEyebrowTextCompact: {
      fontSize: mobileText.meta.fontSize,
    },
    // Sentence case at a readable size, as the platforms' own tag capsules.
    jobPillText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
    },
    jobPillMentoredText: {
      textTransform: "none",
    },
    // The nested variant inherits the value text's metrics; this inline one is
    // a sibling of the label, so it has to state them or it falls back to the
    // system default size and sits off the label's baseline.
    jobPillMentoredInlineText: {
      ...mobileTextWeighted("meta", "medium"),
      textTransform: "none",
    },
    jobPillMentoredInlineTextCompact: {
      fontSize: mobileText.meta.fontSize,
      lineHeight: mobileText.meta.lineHeight,
    },
    jobPillTextCompact: {
      fontSize: mobileText.meta.fontSize,
      lineHeight: mobileText.meta.lineHeight,
    },
    jobPillValueText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
    },
    jobPillValueTextCompact: {
      fontSize: mobileText.meta.fontSize,
    },
    mentoredPill: {
      ...mobilePillOverflow.displayContainer,
      alignSelf: "flex-start",
      borderRadius: mobileRadius.md,
      backgroundColor: mobileColors.controlNeutralBg,
      minHeight: 28,
      justifyContent: "center",
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    mentoredPillText: {
      ...mobileText.meta,
      ...mobilePillOverflow.displayText,
      color: mobileColors.textSecondary,
    },
    // As tall as its buttons even when they move to the split's other pane,
    // so the month's name stays centred on the camera.
    teamHeaderUtilityRow: {
      minHeight: ICON_CONTROL_SIZE,
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      justifyContent: "space-between",
    },
    teamHeaderActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      marginLeft: "auto",
      flexShrink: 0,
      overflow: "visible",
    },
    teamHeaderTitleArea: {
      flex: 1,
      minWidth: 0,
    },
    // The month, as large as Home's week title. It names only the month, so
    // it fits beside Today and the bell at this size.
    teamHeaderTitle: {
      ...mobileText.display,
      color: mobileColors.textPrimary,
      textAlign: "left",
      flexShrink: 1,
      minWidth: 0,
    },
    // The week chevrons and the alerts bell. Shared with the sheet close
    // button, which is the same chrome on a different surface.
    // Ionicons draws its circular arrow clockwise; flipped, it points back.
    iconControlMirrored: {
      transform: [{ scaleX: -1 }],
    },
    weekStripFrame: {
      overflow: "hidden",
    },
    // The team schedule's calendar is a card floating on the page under the
    // month's name, its handle at the card's foot (owner, 2026-11-18,
    // replacing 2026-11-02's header card flush with the top): it reads the
    // same on a phone and in an iPhone Duo's narrow list pane.
    // Split, the month is the list pane's whole page, as in Calendar.
    calendarPlain: {
      paddingTop: mobileSpace.sm,
    },
    // The calendar sits on the page itself, as Calendar's does: no card.
    calendarFlat: {
      paddingTop: mobileSpace.xs,
    },

    dateScheduledDot: {
      position: "absolute",
      top: DATE_SLOT_INSET + DATE_HIGHLIGHT_SIZE + DATE_DOT_GAP,
      width: DATE_DOT_SIZE,
      height: DATE_DOT_SIZE,
      borderRadius: DATE_DOT_SIZE / 2,
      backgroundColor: mobileColors.textSubtle,
    },
    dateScheduledDotSelected: {
      backgroundColor: mobileColors.textPrimary,
    },
    // The dates' own slot already ends in the dot's space, so the handle
    // follows the last row with only its own breathing room.
    calendarDragHandleRow: {
      alignItems: "center",
      justifyContent: "center",
      paddingTop: mobileSpace.sm,
    },
    // The line under the handle already ends the header, so the header
    // adds no space of its own under it; the page's own gap follows.
    // The calendar header is white over the gray page (owner, 2026-12-04).
    calendarStickyShell: {
      backgroundColor: mobileColors.surface,
      paddingBottom: 0,
    },
    // Room for Home's Month on the open iPhone Duo, which insets itself.
    homeMonth: {
      flex: 1,
    },
    // The handle, then the line under it that parts the calendar from the
    // day's list: one light neutral gray, the line running the page's full
    // width past its gutters (owner, 2026-11-22).
    calendarDragHandleTrack: {
      alignSelf: "stretch",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    calendarDragHandleRule: {
      alignSelf: "stretch",
      marginHorizontal: -getScreenGutter(),
      height: DRAG_HANDLE_RULE_HEIGHT,
      backgroundColor: mobileColors.controlNeutralBg,
    },
    // Wider than a sheet's grabber, so it reads as the calendar's own handle.
    calendarDragHandleBar: {
      width: DRAG_HANDLE_BAR_WIDTH,
      height: DRAG_HANDLE_BAR_HEIGHT,
      borderRadius: mobileRadii.pill,
      backgroundColor: mobileColors.controlNeutralBg,
    },
    weekSwipeRowClip: {
      overflow: "hidden",
    },
    weekStripTrack: {
      flexDirection: "row",
    },
    monthCalendarWeekdays: {
      flexDirection: "row",
      gap: mobileSpace.sm,
      marginBottom: mobileSpace.xs,
    },
    monthCalendarWeekdayLabel: {
      ...mobileTextWeighted("meta", "semibold"),
      flex: 1,
      color: mobileColors.textSubtle,
      textAlign: "center",
    },
    monthCalendarWeeks: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
    },
    monthSwipeTrack: {
      flexDirection: "row",
    },
    // A swipe track holds three pages (previous, current, next) and starts one
    // page to the left, all as shares of its frame's width.
    weekStripTrackSized: {
      width: "300%",
      marginLeft: "-100%",
    },
    monthSwipeTrackSized: {
      width: "300%",
      marginLeft: "-100%",
    },
    swipeTrackColumn: {
      width: "33.3333%",
    },
    monthGridColumn: {
      gap: MONTH_GRID_ROW_GAP,
    },
    monthCalendarWeek: {
      flexDirection: "row",
      gap: mobileSpace.sm,
    },
    monthCalendarDaySlot: {
      flex: 1,
      minHeight: WEEK_STRIP_ROW_HEIGHT,
      alignItems: "center",
      justifyContent: "flex-start",
      paddingTop: DATE_SLOT_INSET,
    },
    dateHighlightCircle: {
      width: DATE_HIGHLIGHT_SIZE,
      height: DATE_HIGHLIGHT_SIZE,
      borderRadius: DATE_HIGHLIGHT_SIZE / 2,
      borderWidth: 1,
      borderColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "transparent",
    },
    // As Calendar marks them (owner, 2026-11-21): the chosen day a dark
    // circle, today's date in the brand color, filled once it is also chosen.
    dateHighlightSelected: {
      backgroundColor: mobileColors.textPrimary,
      borderColor: mobileColors.textPrimary,
    },
    dateHighlightTodaySelected: {
      backgroundColor: mobileColors.brand,
      borderColor: mobileColors.brand,
    },
    dateHighlightOutsideMonth: {
      opacity: 0.4,
    },
    // Dates read in Inter's regular weight, as Calendar's do; only the
    // selected day and today step up (owner, 2026-11-02).
    dateHighlightText: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textPrimary,
    },
    dateHighlightTextSelected: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.surface,
    },
    dateHighlightTextToday: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.brand,
    },
    dateHighlightTextTodaySelected: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textInverse,
    },
    alertBadge: {
      position: "absolute",
      // Centers the badge on the button's own ring at the top-right 45°
      // point (button radius 22, badge half-size 8: 22 - 22*sin(45°) - 8 ≈
      // -2 on both axes) rather than tucking it inside the circle.
      top: -2,
      right: -2,
    },
    shiftGroupsList: {
      gap: mobileSpace["3xl"],
      paddingTop: 24,
    },
    shiftGroupBlock: {
      gap: 12,
    },
    shiftGroupDivider: {
      height: 1,
      backgroundColor: mobileColors.borderSubtle,
    },
    shiftGroupHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      // On the card's text line, as a grouped list's header is.
      paddingHorizontal: mobileSpace.lg,
    },
    shiftGroupTitle: {
      flex: 1,
      minWidth: 0,
      ...meGroupTitle,
      color: mobileColors.textPrimary,
    },
    // A title with its focus area under it; no flex, which would collapse the
    // text in a column.
    shiftGroupTitleStack: {
      flexShrink: 1,
      minWidth: 0,
    },
    shiftGroupStackTitle: {
      ...meGroupTitle,
      color: mobileColors.textPrimary,
    },
    shiftGroupFocusArea: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
    shiftGroupTime: {
      flexShrink: 0,
      ...mobileText.bodyStrong,
      color: mobileColors.textSubtle,
      textAlign: "right",
    },
    shiftGroupHeaderStacked: {
      flexDirection: "column",
      alignItems: "stretch",
      gap: mobileSpace.xs,
    },
    shiftGroupTimeStacked: {
      textAlign: "left",
    },
    // A grouped list's section: flat on the page, a hairline only in dark mode,
    // and the rows' own padding for its height.
    teamGroupCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.xs,
    },
    teamGroupMembers: {
      marginTop: 0,
    },
    teamMemberRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: TEAM_MEMBER_ROW_GAP,
      minHeight: 72,
      paddingVertical: 16,
      ...pressableBleed,
    },
    // Between rows only, starting at the name rather than under the avatar.
    teamMemberSeparator: {
      height: StyleSheet.hairlineWidth,
      marginLeft: TEAM_MEMBER_AVATAR_SIZE + TEAM_MEMBER_ROW_GAP,
      backgroundColor: mobileColors.borderSubtle,
    },
    teamMemberAvatar: {
      width: TEAM_MEMBER_AVATAR_SIZE,
      height: TEAM_MEMBER_AVATAR_SIZE,
      borderRadius: TEAM_MEMBER_AVATAR_SIZE / 2,
      backgroundColor: mobileColors.brandSoft,
      borderWidth: 1,
      borderColor: mobileColors.brandBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    teamMemberAvatarText: {
      ...mobileAvatarText(48),
      color: mobileColors.brand,
    },
    teamMemberCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    teamMemberHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    teamMemberNameRow: {
      flex: 1,
      minWidth: 0,
      alignItems: "center",
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    teamMemberName: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    teamMemberTime: {
      ...mobileText.bodyStrong,
      color: mobileColors.textSubtle,
    },
    teamMemberTimeRow: {
      alignItems: "center",
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: mobileSpace.sm,
    },
    teamMemberSplitBadgeRow: {
      alignItems: "flex-start",
    },
    teamMemberRoleRow: {
      flexShrink: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      flexWrap: "wrap",
      gap: 8,
    },
    // Under the name at a raised text size, where a trailing pill squeezed
    // the name column until "Richard Bennett" broke and the split-shift
    // badge truncated beside it.
    teamMemberRoleRowStacked: {
      justifyContent: "flex-start",
    },
  });

/**
 * The hero card on Home's glass top (owner, 2026-11-30): the same card and
 * content, white with dark text in light, the dark surface in dark, layered
 * over the blue card's own styles.
 */
export const createHeroSurfaceStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: mobileColors.surface,
      shadowColor: isDark ? "transparent" : "rgba(15, 23, 42, 0.08)",
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
    },
    badgeText: { color: mobileColors.textSecondary },
    dotActive: { backgroundColor: "#22C55E" },
    dotScheduled: { backgroundColor: mobileColors.brandLight },
    dotMuted: { backgroundColor: mobileColors.textSubtle },
    dateTile: {
      borderColor: mobileColors.border,
      backgroundColor: mobileColors.surfaceSecondary,
    },
    dateWeekday: { color: mobileColors.textSecondary },
    primary: { color: mobileColors.textPrimary },
    secondary: { color: mobileColors.textSecondary },
    progressTrack: { backgroundColor: mobileColors.surfaceSecondary },
    rule: { borderTopColor: mobileColors.borderSubtle },
    collaborators: {
      borderColor: mobileColors.borderSubtle,
      backgroundColor: mobileColors.surfaceSecondary,
    },
  });
