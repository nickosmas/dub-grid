import { PendingRequestBadge } from "./PendingRequestBadge";
import {
  describePendingRequestBanner,
  hasPendingRequestOn,
  type PendingBannerRequest,
} from "../lib/pending-request-days";
import { formatDayShiftSummary, formatShiftHours } from "../lib/dayShiftSummary";
import { PendingRequestBanner } from "./RequestResultBanner";
import { getScheduleEntryEndTime, getScheduleEntryStartTime } from "@dubgrid/schedule-core";
import { ScheduleNoteLabels } from "../../../shared/components/ScheduleNoteLabels";
import {
  getSegmentHeroStatuses,
  heroStatusLabel,
  showsHeroStatus,
  type ShownHeroStatus,
} from "../lib/hero-status";
import { getMeWeekEmptyCopy } from "../lib/me-week-empty";
import { scheduleNotesForRow, scheduleNotesForSegment } from "../lib/scheduleNotes";
import { Fragment, useMemo } from "react";
import { View } from "react-native";
import { FitText } from "../../../shared/components/FitText";
import { AvatarStack } from "../../../shared/components/AvatarStack";
import { Text } from "../../../shared/components/Text";
import { AnimatedMeterFill } from "../../../shared/motion/AnimatedMeterFill";
import { router } from "expo-router";
import { Pressable } from "../../../shared/components/Pressable";
import { PressableRow } from "../../../shared/components/PressableRow";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { WeekDayLabel } from "./WeekDayLabel";
import { ScheduleDateTile } from "./ScheduleDateTile";
import { AbsenceMark } from "./AbsenceMark";
import { CallOffBar } from "./CallOffBar";
import { HeroCountdown } from "./HeroCountdown";
import { SplitShiftSegmentList } from "./SplitShift";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileOnAccent, MAX_FONT_SCALE } from "../../../shared/theme/tokens";
import {
  formatCompactScheduleDate,
  getScheduleEntrySegments,
  getSplitShiftSegmentsForEntry,
  isDeletedScheduleHistory,
  type FeaturedMeScheduleSegment,
  type MobileScheduleWeekDay,
} from "../lib/schedule";
import {
  HERO_CARD_BACKGROUND_DARK,
  HERO_CARD_BACKGROUND_LIGHT,
  HERO_CARD_SHADOW_DARK,
  HERO_CARD_SHADOW_LIGHT,
  HERO_COLLABORATOR_BACKGROUND_DARK,
  HERO_COLLABORATOR_BACKGROUND_LIGHT,
} from "../lib/heroCardTheme";
import { HeroCardBackdrop } from "./HeroCardBackdrop";
import {
  getSegmentStartTime,
  getSegmentEndTime,
  formatShiftmateNames,
  getHeroTiming,
  type HeroTiming,
} from "../lib/scheduleScreenHelpers";
import {
  getMeHeroSupplementalSplitSegments,
  buildRestOfDayAbsenceChip,
  getSegmentCallOff,
  restOfDayAbsenceComesFirst,
  restOfDayAbsenceTimeLabel,
  getScheduleEntrySegmentChange,
  getScheduleItemFocusArea,
  getScheduleItemShiftName,
  getScheduleItemTimeRange,
  getScheduleItemTypeChip,
  getSegmentJobChip,
  getVisibleScheduleItemTypeChip,
  shouldShowMePrimaryTitle,
  type JobChip,
} from "../lib/scheduleScreenChips";

import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import {
  createHeroSurfaceStyles,
  createStyles,
  ME_HERO_AVATAR_SIZE,
} from "../screens/scheduleScreenStyles";
import { AppIcon } from "../../../shared/components/AppIcon";

function MentoredPill() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View accessibilityLabel="Mentored assignment" style={styles.mentoredPill}>
      <Text fit="fixed" style={styles.mentoredPillText}>
        Mentored
      </Text>
    </View>
  );
}

/** The page of the request still waiting on a shift. */
function openRequest(id: string) {
  // The list goes under it, so the page has a way back.
  router.push({ pathname: "/(tabs)/requests/[id]", params: { id } }, { withAnchor: true });
}

/**
 * A shift card's time on one line with its countdown at the end ("Starts in
 * 6h 5m", "3h 10m left"), and the progress bar while it runs: Home's shift
 * card and the shift's detail draw the same row (owner, 2026-12-16). With no
 * countdown its length follows the time, as in a day of several shifts.
 */
export function HeroTimeAndProgress({
  timeRange,
  hours = null,
  timing,
  surface = false,
}: {
  timeRange: string | null;
  /** The shift's length, as "8.5h". */
  hours?: string | null;
  timing: HeroTiming | null;
  /** On a white card, as on Home and in the detail; otherwise the blue card. */
  surface?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const surfaceStyles = useMemo(
    () => createHeroSurfaceStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const sf = surface ? surfaceStyles : null;
  const rowIconColor = surface ? mobileColors.textSecondary : mobileOnAccent.secondary;

  return (
    <>
      {timeRange ? (
        <View style={styles.meHeroScheduleRow}>
          <View style={styles.meHeroTimeRow}>
            <AppIcon color={rowIconColor} name="time" size={HERO_ROW_ICON_SIZE} />
            {/* One line always: a long range shrinks to fit beside its countdown. */}
            <FitText
              align="start"
              fill={timing != null}
              style={[styles.meHeroTimeText, sf?.primary]}
            >
              {timeRange}
            </FitText>
            {!timing && hours ? (
              <Text numberOfLines={1} style={[styles.meHeroProgressLabel, sf?.muted]}>
                {hours}
              </Text>
            ) : null}
          </View>
          {timing ? <HeroCountdown inverse={!surface} timing={timing} /> : null}
        </View>
      ) : null}
      {timing?.progress != null ? (
        <HeroProgressBar progress={timing.progress} surface={surface} />
      ) : null}
    </>
  );
}

/** How far through a running shift is, as Home's shift card draws it. */
export function HeroProgressBar({
  progress,
  surface = false,
}: {
  progress: number;
  /** On a white card, as on Home and in the detail; otherwise the blue card. */
  surface?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const surfaceStyles = useMemo(
    () => createHeroSurfaceStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );

  return (
    <View
      style={[styles.meHeroProgressTrack, surface && surfaceStyles.progressTrack]}
      testID="shift-progress-bar"
    >
      <AnimatedMeterFill
        percent={Math.max(progress, 0.08) * 100}
        style={styles.meHeroProgressFill}
      />
    </View>
  );
}

/**
 * A shift card's status line, as Home's shift card draws it: on a white card,
 * or on blue. Just the word; the countdown ends the time row below it.
 */
export function HeroStatusBadge({
  status,
  inverse = false,
}: {
  status: ShownHeroStatus;
  /** On the blue card rather than a white one. */
  inverse?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const surfaceStyles = useMemo(
    () => createHeroSurfaceStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const sf = inverse ? null : surfaceStyles;
  const dot =
    status === "active"
      ? [styles.meHeroBadgeDotActive, sf?.dotActive]
      : [styles.meHeroBadgeDotScheduled, sf?.dotScheduled];
  // On a white card the word takes its dot's color, so the state reads at a glance.
  const tone = status === "active" ? sf?.statusActive : sf?.statusUpcoming;
  const label = heroStatusLabel(status);

  return (
    <View accessibilityLabel={label} accessible style={styles.meHeroBadgeRow}>
      <View style={styles.meHeroBadge}>
        <View style={[styles.meHeroBadgeDot, dot]} />
        <Text fit="compact" numberOfLines={1} style={[styles.meHeroBadgeText, tone]}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/**
 * A shift's job as a pill, at its designed size whatever the system text
 * size (owner, 2026-12-01): a grown pill truncated its job beside a name.
 */
export function JobPill({
  chip,
  compact,
  eyebrowDisplay = "inside",
  isMentored = chip?.isMentored === true,
}: {
  chip: JobChip | null;
  compact?: boolean;
  eyebrowDisplay?: "inside" | "outside";
  isMentored?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  const accessibilityLabel = chip.eyebrowLabel
    ? `${chip.eyebrowLabel} ${chip.label}${isMentored ? " mentored assignment" : ""}`
    : `Job ${chip.label}${isMentored ? " mentored assignment" : ""}`;
  const showsLabeledValue = chip.eyebrowLabel != null;
  const shouldRenderEyebrowInsidePill = eyebrowDisplay === "inside" && chip.eyebrowLabel;
  const shouldRenderSingleLinePill = !showsLabeledValue || eyebrowDisplay === "outside";

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.jobPill,
        compact && styles.jobPillCompact,
        { backgroundColor: chip.backgroundColor },
      ]}
    >
      {shouldRenderSingleLinePill ? (
        <View style={styles.jobPillInlineTextRow}>
          <Text
            fit="fixed"
            style={[
              styles.jobPillText,
              compact && styles.jobPillTextCompact,
              { color: chip.textColor },
            ]}
          >
            {chip.label}
          </Text>
          {isMentored ? (
            <Text
              fit="fixed"
              style={[
                styles.jobPillMentoredInlineText,
                compact && styles.jobPillMentoredInlineTextCompact,
                { color: chip.textColor },
              ]}
            >
              (Mentored)
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.jobPillTextStack}>
          {shouldRenderEyebrowInsidePill ? (
            <Text
              fit="fixed"
              style={[
                styles.jobPillEyebrowText,
                compact && styles.jobPillEyebrowTextCompact,
                { color: chip.textColor },
              ]}
            >
              {chip.eyebrowLabel}
            </Text>
          ) : null}
          <Text
            fit="fixed"
            style={[
              styles.jobPillValueText,
              compact && styles.jobPillValueTextCompact,
              { color: chip.textColor },
            ]}
          >
            {chip.label}
            {isMentored ? (
              <Text style={[styles.jobPillMentoredText, { color: chip.textColor }]}>
                {" "}
                (Mentored)
              </Text>
            ) : null}
          </Text>
        </View>
      )}
    </View>
  );
}

function MeTypePill({
  chip,
  compact,
  inverseLabel,
  titleScale = "row",
  isMentored = chip?.isMentored === true,
}: {
  chip: JobChip | null;
  compact?: boolean;
  inverseLabel?: boolean;
  titleScale?: "hero" | "row";
  isMentored?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  if (!chip.eyebrowLabel) {
    return <JobPill chip={chip} compact={compact} isMentored={isMentored} />;
  }

  return (
    <View style={styles.meTypePillStack}>
      <Text
        fit="compact"
        style={[
          styles.meTypePillLabel,
          titleScale === "hero" ? styles.meTypePillLabelHero : styles.meTypePillLabelRow,
          inverseLabel && styles.meTypePillLabelInverse,
        ]}
      >
        {chip.eyebrowLabel}
      </Text>
      <JobPill chip={chip} compact={compact} eyebrowDisplay="outside" isMentored={isMentored} />
    </View>
  );
}

function MeHeroShiftmates({
  entries,
  isLast,
  surface = false,
}: {
  entries: MobileScheduleEntry[];
  /** Nothing follows it on the card, so it sits on the card's corner curve. */
  isLast: boolean;
  surface?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const surfaceStyles = useMemo(
    () => createHeroSurfaceStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );

  if (entries.length === 0) {
    return null;
  }

  const ground = surface
    ? surfaceStyles.collaborators.backgroundColor
    : isDark
      ? HERO_COLLABORATOR_BACKGROUND_DARK
      : HERO_COLLABORATOR_BACKGROUND_LIGHT;
  const collaboratorBackground = surface
    ? surfaceStyles.collaborators
    : { backgroundColor: ground };

  return (
    <View
      accessibilityLabel={`Working with ${formatShiftmateNames(
        entries.map((entry) => entry.employeeName ?? ""),
      )}`}
      accessible
      style={[
        styles.meHeroCollaborators,
        collaboratorBackground,
        isLast && styles.meHeroCollaboratorsLast,
      ]}
      testID="me-hero-shiftmates"
    >
      <View style={styles.meHeroCollaboratorLabelRow}>
        <AppIcon
          color={surface ? mobileColors.textSecondary : mobileOnAccent.tertiary}
          name="people"
          size={HERO_ROW_ICON_SIZE}
        />
        <Text style={[styles.meHeroCollaboratorLabel, surface && surfaceStyles.primary]}>
          Working with
        </Text>
      </View>
      <AvatarStack
        countColor={surface ? mobileColors.textPrimary : mobileColors.textInverse}
        ground={ground}
        people={entries.map((entry) => ({
          id: entry.employeeId,
          initials: getInitials(entry.employeeName),
          avatarColor: entry.employeeAvatarColor,
        }))}
        size={ME_HERO_AVATAR_SIZE}
      />
    </View>
  );
}

/** Where a half sits among its entry's segments, by identity or by content. */
function findSegmentIndex(
  segments: readonly MobileScheduleEntrySegment[],
  segment: MobileScheduleEntrySegment,
): number {
  const same = segments.indexOf(segment);
  if (same >= 0) return same;
  return segments.findIndex(
    (candidate) =>
      candidate.shiftId === segment.shiftId &&
      candidate.jobId === segment.jobId &&
      candidate.startTime === segment.startTime &&
      candidate.focusAreaId === segment.focusAreaId,
  );
}

/**
 * A shift's notes on a row showing one half: each note on one half, as in
 * shift detail. A removed shift shows none.
 */
export function getSegmentScheduleNotes(
  entry: MobileScheduleEntry,
  segment: MobileScheduleEntrySegment | null | undefined,
) {
  if (isDeletedScheduleHistory(entry)) return [];
  const segments = getScheduleEntrySegments(entry);
  const index = segment ? findSegmentIndex(segments, segment) : -1;
  return scheduleNotesForSegment(entry.indicators, segments, Math.max(index, 0));
}

/** What My schedule says of a week with no shift of yours to show. */
export function MeWeekEmpty({
  currentDate,
  hasWeekItems = false,
  weekDays,
  tinted = false,
}: {
  currentDate: string;
  hasWeekItems?: boolean;
  weekDays?: readonly MobileScheduleWeekDay[];
  /** On a colored ground, such as Home's blue wash. */
  tinted?: boolean;
}) {
  // Late in a week that had shifts, "nothing scheduled this week" sat over
  // a list of them; what is true is that nothing more is coming.
  const empty = getMeWeekEmptyCopy({
    weekDates: weekDays?.map((day) => day.date) ?? [],
    today: currentDate,
    hasWeekItems,
  });
  return (
    <View testID="me-empty-schedule-state">
      <EmptyStateCard
        scene={empty.scene}
        sceneTinted={tinted}
        sceneWeek={
          weekDays && weekDays.length === 7
            ? {
                letters: weekDays.map((day) => day.weekdayLabel.charAt(0)),
                todayIndex: empty.todayIndex,
              }
            : undefined
        }
        title={empty.title}
        body={empty.body}
      />
    </View>
  );
}

// Every context row on the hero (focus area, time, notes) leads with one
// icon, all one size so the rows' text starts in one column.
const HERO_ROW_ICON_SIZE = 20;

// The first-run tour renders this card with sample data
// (`onboarding/components/previews`), so it is exported.
export function MeHeroCard({
  currentDate,
  currentTime,
  featuredItem,
  status,
  timing,
  shiftmates,
  hasWeekItems = false,
  weekDays,
  onPress,
  surface = false,
  oneShift = false,
  showPastChanges = false,
  pendingRequest = null,
}: {
  currentDate: string;
  currentTime: string;
  featuredItem: FeaturedMeScheduleSegment["item"];
  status: FeaturedMeScheduleSegment["status"];
  timing: HeroTiming | null;
  shiftmates: MobileScheduleEntry[];
  /** Whether Your Week below has any scheduled day; the empty copy differs. */
  hasWeekItems?: boolean;
  /** The week on screen, so the empty scene's day letters and marks match it. */
  weekDays?: readonly MobileScheduleWeekDay[];
  onPress?: () => void;
  /** White with dark text on Home, phone and iPhone Duo, instead of the blue card. */
  surface?: boolean;
  /** Only the featured shift, where the day's other shift has a card of its own. */
  oneShift?: boolean;
  /** An Admin still sees a past day's change tags. */
  showPastChanges?: boolean;
  /** The waiting request on the featured shift, from `findPendingRequestOn`; it opens its page. */
  pendingRequest?: PendingBannerRequest | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const surfaceStyles = useMemo(
    () => createHeroSurfaceStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const sf = surface ? surfaceStyles : null;
  const inverse = !surface;
  const rowIconColor = surface ? mobileColors.textSecondary : mobileOnAccent.secondary;

  if (!featuredItem) {
    return (
      <MeWeekEmpty
        currentDate={currentDate}
        hasWeekItems={hasWeekItems}
        tinted={surface}
        weekDays={weekDays}
      />
    );
  }
  // The hero stands for the whole day, halves included, so it lists every note.
  const heroNotes = isDeletedScheduleHistory(featuredItem.entry)
    ? []
    : oneShift
      ? getSegmentScheduleNotes(featuredItem.entry, featuredItem.segment)
      : scheduleNotesForRow(featuredItem.entry.indicators);

  const heroStatus: ShownHeroStatus | null = showsHeroStatus(status) ? status : null;
  const shiftName = getScheduleItemShiftName(featuredItem);
  const visibleTypeChip = getVisibleScheduleItemTypeChip(mobileColors, isDark, featuredItem);
  // An absence is one fact: the card leads with the absence's own name, with
  // no status line and no "Absence" eyebrow or pill restating it.
  const isAbsenceHero = visibleTypeChip?.kind === "absence";
  const typeChip = isAbsenceHero ? null : visibleTypeChip;
  // Part of the shift called off: the scheduled time as worked and absent stretches.
  const heroCallOff = isAbsenceHero
    ? null
    : getSegmentCallOff(featuredItem.entry, featuredItem.segment);
  // An absence elsewhere in the day sits beside the pill; the bar names its own.
  const heroRestOfDayChip =
    isAbsenceHero || heroCallOff
      ? null
      : buildRestOfDayAbsenceChip(mobileColors, isDark, featuredItem.entry);
  const heroTitle = isAbsenceHero ? visibleTypeChip.label : shiftName;
  const shouldShowShiftName = isAbsenceHero || shouldShowMePrimaryTitle(shiftName, typeChip);
  // Plain times beside the date tile, which says the day, so the countdown fits
  // beside them on one line (owner, 2026-12-16).
  const timeRange = getScheduleItemTimeRange(featuredItem);
  const splitSegments = featuredItem ? getSplitShiftSegmentsForEntry(featuredItem.entry) : [];
  const splitShiftCount = splitSegments.length;
  const focusAreaName = getScheduleItemFocusArea(featuredItem);
  const heroSplitSegments = getMeHeroSupplementalSplitSegments(
    featuredItem,
    oneShift ? [] : splitSegments,
    currentDate,
    currentTime,
  );
  // Beside a shift's name, only what happened to that shift: the other shift
  // follows under its own name, so no count is needed.
  // Two shifts: the card is headed by the day, as Shift detail is.
  // Only while the card shows more than one shift: once the first is done the
  // card holds the shift left, as on any one-shift day.
  const isSplitDay = heroSplitSegments.segments.length > 0 && !isAbsenceHero;
  const daySummary = isSplitDay
    ? formatDayShiftSummary(featuredItem.entry.date, splitSegments)
    : null;
  const rolePills =
    typeChip || heroRestOfDayChip ? (
      <View style={styles.meHeroRoleRow}>
        <MeTypePill
          chip={typeChip}
          compact
          inverseLabel={inverse}
          isMentored={featuredItem.segment.isMentored === true}
          titleScale="hero"
        />
        {heroRestOfDayChip ? (
          <AbsenceMark inverse={inverse} label={heroRestOfDayChip.label} />
        ) : null}
      </View>
    ) : featuredItem.segment.isMentored ? (
      <MentoredPill />
    ) : null;
  const statusBadge = heroStatus ? <HeroStatusBadge inverse={inverse} status={heroStatus} /> : null;
  const heroHours =
    isAbsenceHero || heroCallOff
      ? null
      : formatShiftHours(
          getSegmentStartTime(featuredItem.segment) ??
            getScheduleEntryStartTime(featuredItem.entry),
          getSegmentEndTime(featuredItem.segment) ?? getScheduleEntryEndTime(featuredItem.entry),
        );
  const pendingBanner = pendingRequest ? (
    <PendingRequestBanner
      banner={describePendingRequestBanner(pendingRequest, {
        employeeId: featuredItem.entry.employeeId,
        // Only their own shifts are here, and nobody decides their own.
        canApprove: false,
      })}
      onPress={() => openRequest(pendingRequest.id)}
    />
  ) : null;
  // Two shifts each carry their own status, so the card says which is on
  // duty: the featured shift keeps the card's, the others get theirs.
  const splitStatuses = isSplitDay
    ? getSegmentHeroStatuses({
        segments: splitSegments.map((segment) => ({
          start: getSegmentStartTime(segment),
          end: getSegmentEndTime(segment),
        })),
        date: featuredItem.date,
        todayDate: currentDate,
        now: currentTime,
      })
    : [];
  const getListedSegmentStatus = (segment: MobileScheduleEntrySegment): ShownHeroStatus | null => {
    const index = splitSegments.indexOf(segment);
    const found = index >= 0 ? splitStatuses[index] : undefined;
    if (!found) return null;
    const own = found === "upcoming" && status === "upcoming" ? "scheduled" : found;
    return showsHeroStatus(own) ? own : null;
  };
  const cardContent = (
    <View style={styles.meHeroContent}>
      <View style={styles.meHeroHeader}>
        <View style={styles.meHeroHeaderCopy}>
          {isSplitDay ? null : statusBadge}
          {isSplitDay ? (
            <>
              <Text style={[styles.meHeroTitle, sf?.primary]}>{`${splitShiftCount} shifts`}</Text>
              {daySummary ? (
                <Text style={[styles.meHeroDaySummary, sf?.secondary]}>{daySummary}</Text>
              ) : null}
            </>
          ) : null}
          {!isSplitDay && (shouldShowShiftName || rolePills) ? (
            <View style={styles.meHeroTitleRow}>
              {shouldShowShiftName ? (
                <Text style={[styles.meHeroTitle, sf?.primary]}>{heroTitle}</Text>
              ) : null}
              {rolePills}
            </View>
          ) : null}
        </View>
        {/* The header above names the week's dates, so the tile keeps the weekday. */}
        <ScheduleDateTile
          date={featuredItem.date}
          monthShown
          todayDate={currentDate}
          tone={surface ? "card" : "onAccent"}
        />
      </View>
      {isSplitDay ? <View style={[styles.meHeroDayRule, sf?.rule]} /> : null}
      {isSplitDay ? (
        <View style={styles.meHeroShiftGroup}>
          {statusBadge}
          <View style={styles.meHeroTitleRow}>
            <Text style={[styles.meHeroShiftTitle, sf?.primary]}>{shiftName}</Text>
            {rolePills}
          </View>
        </View>
      ) : null}
      {focusAreaName || timeRange || timing?.progress != null ? (
        <View style={styles.meHeroContextGroup}>
          {focusAreaName ? (
            <View style={styles.meHeroAreaRow}>
              <AppIcon color={rowIconColor} name="focusArea" size={HERO_ROW_ICON_SIZE} />
              <Text style={[styles.meHeroAreaLabel, sf?.secondary]}>{focusAreaName}</Text>
            </View>
          ) : null}
          <HeroTimeAndProgress
            hours={heroHours}
            surface={surface}
            timeRange={timeRange}
            timing={timing}
          />
          {heroCallOff ? (
            <CallOffBar live={timing?.progress != null} stretches={heroCallOff} />
          ) : null}
        </View>
      ) : null}
      {heroNotes.length > 0 ? (
        <View style={styles.meHeroNotesRow}>
          <AppIcon
            color={rowIconColor}
            name="note"
            size={HERO_ROW_ICON_SIZE}
            style={styles.meHeroNotesIcon}
          />
          <ScheduleNoteLabels
            inverse={inverse}
            notes={heroNotes}
            showIcon={false}
            style={styles.meHeroNotesList}
            textVariant="rowTitle"
          />
        </View>
      ) : null}
      {pendingBanner}
      <MeHeroShiftmates
        entries={shiftmates}
        isLast={heroSplitSegments.segments.length === 0}
        surface={surface}
      />
      {heroSplitSegments.segments.length > 0 ? (
        <SplitShiftSegmentList
          dashedDividers
          inverse={inverse}
          leadingDivider
          renderSegmentChip={(segment) => (
            <JobPill
              chip={getSegmentJobChip(mobileColors, isDark, segment)}
              compact
              eyebrowDisplay="outside"
              isMentored={segment.isMentored === true}
            />
          )}
          renderSegmentHeader={(segment) => {
            const segmentStatus = getListedSegmentStatus(segment);
            return segmentStatus ? (
              <HeroStatusBadge inverse={!surface} status={segmentStatus} />
            ) : null;
          }}
          getSegmentCountdown={(segment) =>
            getHeroTiming(
              featuredItem.entry,
              getSegmentStartTime(segment),
              getSegmentEndTime(segment),
              "scheduled",
              currentDate,
              currentTime,
            )
          }
          getSegmentTimingLabel={(segment) =>
            formatShiftHours(getSegmentStartTime(segment), getSegmentEndTime(segment))
          }
          segmentLabelTotalCount={splitShiftCount}
          segments={heroSplitSegments.segments}
          showWhenSingle
          suppressCountAccessibilityLabel
          variant="hero"
        />
      ) : null}
    </View>
  );

  const heroGradient = surface ? null : <HeroCardBackdrop isDark={isDark} />;
  const heroCardThemeStyle = surface
    ? surfaceStyles.card
    : {
        backgroundColor: isDark ? HERO_CARD_BACKGROUND_DARK : HERO_CARD_BACKGROUND_LIGHT,
        shadowColor: isDark ? HERO_CARD_SHADOW_DARK : HERO_CARD_SHADOW_LIGHT,
      };

  return (
    <View style={styles.meSectionBlock}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => [
            styles.meHeroCard,
            heroCardThemeStyle,
            pressed && styles.meHeroCardPressed,
          ]}
          testID="me-hero-card"
        >
          <View style={styles.meHeroCardClip}>
            {heroGradient}
            {cardContent}
          </View>
        </Pressable>
      ) : (
        <View style={[styles.meHeroCard, heroCardThemeStyle]} testID="me-hero-card">
          <View style={styles.meHeroCardClip}>
            {heroGradient}
            {cardContent}
          </View>
        </View>
      )}
    </View>
  );
}

export function UpcomingShiftsSection({
  items,
  onPressEntry,
  onPressDay,
  onOpenUnscheduledDay,
  highlightedDate,
  todayDate,
  weekDays,
  showPastChanges = false,
  pendingRequestDays,
}: {
  items: Array<NonNullable<FeaturedMeScheduleSegment["item"]>>;
  onPressEntry: (entry: MobileScheduleEntry) => void;
  /** Set in a split view, where an Unscheduled day opens that day beside the list. */
  onPressDay?: (date: string) => void;
  /** Off a split view, an Unscheduled day opens as its own page, as a shift does. */
  onOpenUnscheduledDay?: (date: string) => void;
  /** The day shown beside the list in a split view. */
  highlightedDate?: string | null;
  todayDate: string;
  weekDays: MobileScheduleWeekDay[];
  /** An Admin still sees a past day's change tags and removed shifts. */
  showPastChanges?: boolean;
  /** Shifts with a waiting request on them, from `pendingRequestDays`; read with `hasPendingRequestOn`. */
  pendingRequestDays?: ReadonlySet<string>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  if (weekDays.length === 0) {
    return null;
  }

  const itemsByDate = new Map<string, Array<NonNullable<FeaturedMeScheduleSegment["item"]>>>();
  items.forEach((item) => {
    // A removed shift is told in What changed, never shown as a row (item 62).
    if (getScheduleEntrySegmentChange(item.entry, item.segment)?.kind === "deleted") return;

    const dateItems = itemsByDate.get(item.date) ?? [];
    dateItems.push(item);
    itemsByDate.set(item.date, dateItems);
  });
  const inSplit = onPressDay !== undefined;
  const groupedItems = weekDays.map((day) => ({
    date: day.date,
    items: itemsByDate.get(day.date) ?? [],
  }));

  return (
    // No heading: Home's title already names the week, and its hours sit
    // under that title.
    <View accessibilityLabel="Your week" style={styles.upcomingSectionBlock}>
      <View style={[styles.upcomingShiftsCard, inSplit && styles.upcomingShiftsCardSplit]}>
        {groupedItems.map((group, groupIndex) => {
          const isToday = group.date === todayDate;
          // Today's blue date marks it, so its row has no tint (owner,
          // 2026-12-06). Beside the day on an open iPhone Duo the rows are
          // compact, and the picked day's gray marks where you are.
          const groupStyle = inSplit
            ? [styles.upcomingDateGroup, styles.upcomingDateGroupSplit]
            : styles.upcomingDateGroup;
          const besidePick =
            group.date === highlightedDate ||
            groupedItems[groupIndex - 1]?.date === highlightedDate;
          const content = (pressed: boolean) => (
            <>
              {group.date === highlightedDate || pressed ? (
                <View
                  pointerEvents="none"
                  style={styles.upcomingDateGroupPicked}
                  testID={
                    group.date === highlightedDate ? `upcoming-marked-${group.date}` : undefined
                  }
                />
              ) : null}
              {groupIndex > 0 && !(inSplit && besidePick) ? (
                <View
                  style={[styles.upcomingDaySeparator, inSplit && styles.upcomingDaySeparatorSplit]}
                />
              ) : null}
              <View style={[styles.upcomingDateColumn, inSplit && styles.upcomingDateColumnSplit]}>
                <WeekDayLabel
                  date={group.date}
                  isPast={group.date < todayDate}
                  isToday={isToday}
                  muted={inSplit && group.items.length === 0}
                  todayTestID={`upcoming-today-date-${group.date}`}
                />
              </View>

              {/* In a split the day's own press takes every touch on it. */}
              <View pointerEvents={inSplit ? "none" : "auto"} style={styles.upcomingDateShiftStack}>
                {group.items.length === 0 ? (
                  <View
                    accessibilityLabel={`Unscheduled ${formatCompactScheduleDate(group.date)}`}
                    style={[
                      styles.upcomingUnscheduledRow,
                      inSplit && styles.upcomingUnscheduledRowSplit,
                    ]}
                    testID={`upcoming-unscheduled-row-${group.date}`}
                  >
                    <Text
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={styles.upcomingUnscheduledTitle}
                    >
                      Unscheduled
                    </Text>
                  </View>
                ) : (
                  <>
                    {[...new Set(group.items.map((item) => item.entry))].map((entry) => {
                      const restOfDayChip = restOfDayAbsenceComesFirst(entry)
                        ? buildRestOfDayAbsenceChip(mobileColors, isDark, entry)
                        : null;
                      return restOfDayChip ? (
                        <Fragment key={`${entry.employeeId}:${entry.date}:arrived-late`}>
                          <PressableRow
                            onPress={() => onPressEntry(entry)}
                            style={[
                              styles.upcomingShiftRow,
                              inSplit && styles.upcomingShiftRowSplit,
                            ]}
                          >
                            <View
                              style={[
                                styles.upcomingShiftCopy,
                                inSplit && styles.upcomingShiftCopySplit,
                              ]}
                              testID={`upcoming-rest-of-day-row-${group.date}`}
                            >
                              <AbsenceMark label={restOfDayChip.label} />
                              <Text
                                maxFontSizeMultiplier={MAX_FONT_SCALE}
                                style={styles.upcomingShiftArea}
                              >
                                {restOfDayAbsenceTimeLabel(entry)}
                              </Text>
                            </View>
                          </PressableRow>
                          <UpcomingShiftDivider />
                        </Fragment>
                      ) : null;
                    })}
                    {group.items.map((item, itemIndex) => {
                      const typeChip = getScheduleItemTypeChip(mobileColors, isDark, item);
                      const shiftName = getScheduleItemShiftName(item);
                      const shouldShowShiftName = shouldShowMePrimaryTitle(shiftName, typeChip);
                      const focusAreaName = getScheduleItemFocusArea(item);
                      const timeRange = getScheduleItemTimeRange(item, { namesDays: true });
                      const typePill = (
                        <MeTypePill
                          chip={typeChip}
                          compact
                          isMentored={item.segment.isMentored === true}
                        />
                      );
                      // An absence's pill sits under its own heading instead.
                      const pillBesideName = shouldShowShiftName && !typeChip?.eyebrowLabel;

                      return (
                        <Fragment key={item.key}>
                          {itemIndex > 0 ? <UpcomingShiftDivider /> : null}
                          <PressableRow
                            onPress={() => onPressEntry(item.entry)}
                            style={[
                              styles.upcomingShiftRow,
                              inSplit && styles.upcomingShiftRowSplit,
                            ]}
                          >
                            <View
                              style={[
                                styles.upcomingShiftCopy,
                                inSplit && styles.upcomingShiftCopySplit,
                              ]}
                            >
                              {shouldShowShiftName || timeRange || focusAreaName ? (
                                <View style={styles.upcomingShiftHeading}>
                                  {shouldShowShiftName ? (
                                    <View style={styles.upcomingShiftTitleMeta}>
                                      <Text
                                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                                        style={styles.upcomingShiftTitle}
                                      >
                                        {shiftName}
                                      </Text>
                                      {pillBesideName ? typePill : null}
                                    </View>
                                  ) : null}
                                  {timeRange ? (
                                    <Text
                                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                                      style={styles.upcomingShiftTimeText}
                                    >
                                      {timeRange}
                                    </Text>
                                  ) : null}
                                  {focusAreaName ? (
                                    <Text
                                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                                      style={styles.upcomingShiftFocusArea}
                                    >
                                      {focusAreaName}
                                    </Text>
                                  ) : null}
                                </View>
                              ) : null}
                              {pillBesideName ? null : typePill}
                              {pendingRequestDays &&
                              hasPendingRequestOn(
                                pendingRequestDays,
                                item.entry.employeeId,
                                item.date,
                                item.segment,
                              ) ? (
                                <PendingRequestBadge />
                              ) : null}
                              <ScheduleNoteLabels
                                notes={getSegmentScheduleNotes(item.entry, item.segment)}
                              />
                            </View>
                          </PressableRow>
                        </Fragment>
                      );
                    })}
                    {[...new Set(group.items.map((item) => item.entry))].map((entry) => {
                      // A worked cell's absence beside its shifts (items 45
                      // and 50) is its own row after them, or before them
                      // when they arrived late, with the time it covers.
                      const restOfDayChip = buildRestOfDayAbsenceChip(mobileColors, isDark, entry);
                      return restOfDayChip && !restOfDayAbsenceComesFirst(entry) ? (
                        <Fragment key={`${entry.employeeId}:${entry.date}:rest-of-day`}>
                          <UpcomingShiftDivider />
                          <PressableRow
                            onPress={() => onPressEntry(entry)}
                            style={[
                              styles.upcomingShiftRow,
                              inSplit && styles.upcomingShiftRowSplit,
                            ]}
                          >
                            <View
                              style={[
                                styles.upcomingShiftCopy,
                                inSplit && styles.upcomingShiftCopySplit,
                              ]}
                              testID={`upcoming-rest-of-day-row-${group.date}`}
                            >
                              <AbsenceMark label={restOfDayChip.label} />
                              <Text
                                maxFontSizeMultiplier={MAX_FONT_SCALE}
                                style={styles.upcomingShiftArea}
                              >
                                {restOfDayAbsenceTimeLabel(entry) ?? "Part of the day"}
                              </Text>
                            </View>
                          </PressableRow>
                        </Fragment>
                      ) : null;
                    })}
                  </>
                )}
              </View>
            </>
          );
          // In a split the whole day, its date included, is one tap target,
          // as an Unscheduled day is off it.
          const onPressGroup = inSplit
            ? onPressDay
            : group.items.length === 0
              ? onOpenUnscheduledDay
              : undefined;
          return onPressGroup ? (
            <Pressable
              key={group.date}
              accessibilityLabel={formatCompactScheduleDate(group.date)}
              accessibilityRole="button"
              accessibilityState={{ selected: group.date === highlightedDate }}
              onPress={() => onPressGroup(group.date)}
              style={groupStyle}
              testID={isToday ? `upcoming-today-row-${group.date}` : undefined}
            >
              {({ pressed }) => content(pressed)}
            </Pressable>
          ) : (
            <View
              key={group.date}
              style={groupStyle}
              testID={isToday ? `upcoming-today-row-${group.date}` : undefined}
            >
              {content(false)}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function UpcomingShiftDivider() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View
      pointerEvents="none"
      style={styles.upcomingShiftDivider}
      testID="upcoming-shift-divider"
    />
  );
}

export function getInitials(name: string): string {
  const parts = name.match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu)?.filter(Boolean) ?? [];

  if (parts.length === 0) {
    return "?";
  }

  const first = parts[0]?.charAt(0).toUpperCase() ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0).toUpperCase() ?? "") : "";

  return `${first}${last}` || "?";
}
