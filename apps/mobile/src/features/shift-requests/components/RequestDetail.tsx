import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describeShiftRequestMark } from "@dubgrid/domain";
import { describeRequestForViewer, formatScheduleDayLabel } from "@dubgrid/schedule-core";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "../../../shared/components/AppText";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { SkeletonGroup, SkeletonLine } from "../../../shared/components/skeleton";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useDayRoster } from "../hooks/useDayRoster";
import { PaneTitle } from "../../../shared/layout/PaneTitle";
import { withRequestParties, type DayRosterParty, type DayRosterShift } from "../lib/day-roster";
import { buildRequestResolvers } from "../lib/request-resolvers";
import { requestParties, shiftRosterKey } from "../lib/request-parties";
import { RequestMarkBadge } from "./RequestMarkBadge";
import { RequestListSection } from "./RequestListSection";

export { shiftRosterKey };

const ROSTER_FACE_SIZE = 32;
const ASKER_FACE_SIZE = 44;

const askedFormatter = (timeZone: string | null | undefined) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : null),
  });

/**
 * The whole request, the right pane of the split view on an open iPhone Duo:
 * who asked what and when, its banner and shifts, then who
 * works the shifts it is about. The card already spells out what answering
 * does, so nothing above it repeats that. The list beside it only names each
 * request.
 */
export function RequestDetail({
  request,
  heading,
  card,
  viewerEmpId,
  now,
  timeZone,
  titleInHeader = false,
}: {
  request: MobileShiftRequest;
  /** The kind of request, and who asked what. */
  heading: { title: string; subtitle: string };
  /** The request's banner and shifts; its answers sit at the page's foot. */
  card: ReactNode;
  viewerEmpId: string | null;
  now: Date;
  timeZone: string | null | undefined;
  /** The page's native bar holds the title; the page shows only what's under it. */
  titleInHeader?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const asked = useMemo(
    () => describeRequestAsked(request, viewerEmpId, bootstrap, timeZone),
    [request, viewerEmpId, bootstrap, timeZone],
  );
  const days = useMemo(() => requestDays(request), [request]);
  const parties = useMemo(() => requestParties(request, viewerEmpId), [request, viewerEmpId]);

  return (
    <View style={styles.page}>
      <RequestDetailHeading
        asked={asked}
        heading={heading}
        request={request}
        titleInHeader={titleInHeader}
      />
      {card}
      {days.map((day) => (
        <ShiftRoster
          date={day.date}
          key={day.date}
          now={now}
          parties={parties.filter((party) => party.date === day.date)}
          shifts={day.shifts}
          timeZone={timeZone}
        />
      ))}
    </View>
  );
}

/** When the request was asked, as the heading's quiet line says it. */
export function describeRequestAsked(
  request: MobileShiftRequest,
  viewerEmpId: string | null,
  bootstrap: Parameters<typeof buildRequestResolvers>[1],
  timeZone: string | null | undefined,
): string | null {
  const formatter = askedFormatter(timeZone);
  return (
    describeRequestForViewer({
      request,
      viewerEmpId,
      resolvers: buildRequestResolvers(request, bootstrap),
      formatAsked: (date) => formatter.format(date),
    })?.asked ?? null
  );
}

/** The kind of request, then who asked what, on the asker's face, and when. */
export function RequestDetailHeading({
  request,
  heading,
  asked,
  titleInHeader = false,
}: {
  request: MobileShiftRequest;
  heading: { title: string; subtitle: string };
  asked: string | null;
  titleInHeader?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View style={styles.heading}>
      {titleInHeader ? null : <PaneTitle title={heading.title} />}
      <View style={styles.asker}>
        <PersonAvatar
          avatarColor={request.requesterAvatarColor}
          id={request.requesterEmpId}
          name={request.requesterName}
          size={ASKER_FACE_SIZE}
        >
          <RequestMarkBadge
            faceSize={ASKER_FACE_SIZE}
            ground={mobileColors.background}
            mark={describeShiftRequestMark(request)}
          />
        </PersonAvatar>
        <View style={styles.askerText}>
          <AppText tone="secondary" variant="body">
            {heading.subtitle}
          </AppText>
          {asked ? (
            <AppText tone="muted" variant="meta">
              {asked}
            </AppText>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * Each day the request touches and the shift on it the request is about: the
 * asker's on their date, the other person's on theirs (both when it's one day).
 */
export function requestDays(
  request: MobileShiftRequest,
): { date: string; shifts: ReadonlySet<string> }[] {
  const days = new Map<string, Set<string>>();
  const add = (
    date: string | null,
    state: MobileShiftRequest["requesterState"] | null | undefined,
    presentation: MobileShiftRequest["requesterPresentation"] | null | undefined,
  ) => {
    if (!date || !state || !presentation) return;
    const shifts = days.get(date) ?? new Set<string>();
    days.set(date, shifts);
    const key = shiftRosterKey(state, presentation);
    if (key) shifts.add(key);
  };
  add(request.requesterShiftDate, request.requesterState, request.requesterPresentation);
  add(request.targetShiftDate, request.targetState, request.targetPresentation);
  return [...days].map(([date, shifts]) => ({ date, shifts }));
}

/**
 * Shifts on one day, with everyone working them now. The people a request
 * involves come first on their shift, named in bold and tagged with their part.
 */
export function ShiftRoster({
  date,
  shifts,
  parties,
  now,
  timeZone,
}: {
  date: string;
  shifts: ReadonlySet<string>;
  parties?: readonly DayRosterParty[];
  now: Date;
  timeZone: string | null | undefined;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const dayRoster = useDayRoster(date, shifts);
  const rosterShifts = useMemo(
    () =>
      dayRoster.shifts && parties?.length
        ? withRequestParties(dayRoster.shifts, parties)
        : dayRoster.shifts,
    [dayRoster.shifts, parties],
  );
  const showSkeleton = useSkeletonGate(dayRoster.isLoading);
  const title = shiftRosterTitle(date, now, timeZone);
  if (showSkeleton) {
    return (
      <RequestListSection title={title}>
        <SkeletonGroup style={[styles.roster, styles.rosterRow]} testID="roster-skeleton">
          <SkeletonLine variant="rowTitle" width="48%" />
          <SkeletonLine variant="body" width="36%" />
          <SkeletonLine variant="body" width="42%" />
        </SkeletonGroup>
      </RequestListSection>
    );
  }
  if (dayRoster.isError) {
    return (
      <StatusBanner
        actionLabel="Try again"
        title="Couldn't load who's working"
        onAction={dayRoster.retry}
      />
    );
  }
  if (!rosterShifts || rosterShifts.length === 0) return null;

  return <ShiftRosterList shifts={rosterShifts} title={title} />;
}

/** One day's shifts the request is about, and everyone working them. */
export function ShiftRosterList({
  title,
  shifts,
}: {
  title: string;
  shifts: readonly DayRosterShift[];
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <RequestListSection title={title}>
      <View style={styles.roster}>
        {shifts.map((shift, index) => (
          <View key={shift.key} style={[styles.rosterRow, index > 0 && styles.rosterRowDivider]}>
            <View style={styles.rosterShift}>
              <AppText variant="rowTitle">
                {[shift.title, shift.focusArea].filter(Boolean).join(" · ")}
              </AppText>
              {shift.time ? (
                <AppText tone="secondary" variant="meta">
                  {shift.time}
                </AppText>
              ) : null}
            </View>
            {shift.people.map((person, personIndex) => (
              <View
                key={`${person.employeeId}-${personIndex}`}
                style={styles.rosterPerson}
                testID={person.role ? "roster-request-party" : undefined}
              >
                <View style={styles.rosterNameLine}>
                  <PersonAvatar
                    avatarColor={person.avatarColor}
                    id={person.employeeId}
                    name={person.faceName ?? person.name}
                    size={ROSTER_FACE_SIZE}
                  />
                  <AppText
                    style={styles.rosterName}
                    tone={person.role ? undefined : "secondary"}
                    variant={person.role ? "rowTitle" : "body"}
                  >
                    {person.name}
                  </AppText>
                </View>
                {person.time ? (
                  <AppText tone="secondary" variant="meta">
                    {person.time}
                  </AppText>
                ) : null}
              </View>
            ))}
          </View>
        ))}
      </View>
    </RequestListSection>
  );
}

/** "Working Tue, Dec 29", or "Working today, Dec 6". */
export function shiftRosterTitle(
  date: string,
  now: Date,
  timeZone: string | null | undefined,
): string {
  return `Working ${lowerRelativeDay(formatScheduleDayLabel(date, now, timeZone))}`;
}

/** "Today, Dec 6" reads "today, Dec 6" after a verb; a weekday keeps its capital. */
function lowerRelativeDay(label: string): string {
  return /^(Today|Tomorrow|Yesterday)\b/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}

function createStyles(mobileColors: MobileColors, isDark: boolean) {
  return StyleSheet.create({
    page: {
      gap: mobileSpace.lg,
    },
    heading: {
      gap: mobileSpace.sm,
    },
    asker: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    askerText: {
      flex: 1,
      minWidth: 0,
    },
    roster: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
    rosterRow: {
      gap: mobileSpace.xs,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    rosterShift: {
      gap: 0,
      marginBottom: mobileSpace.xs,
    },
    rosterPerson: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.sm,
      justifyContent: "space-between",
    },
    rosterNameLine: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: mobileSpace.sm,
    },
    rosterName: {
      flexShrink: 1,
    },
    rosterRowDivider: {
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
  });
}
