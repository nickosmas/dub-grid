import type {
  MobileShiftRequest,
  ResolvedSchedulePresentation,
  ScheduleCellState,
} from "@dubgrid/contracts";
import {
  describeRequestForViewer,
  formatScheduleDayLabel,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryCategoryKey,
} from "@dubgrid/schedule-core";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "../../../shared/components/AppText";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileRadii, mobileSpace, type MobileColors } from "../../../shared/theme/tokens";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useDayRoster } from "../hooks/useDayRoster";
import { PaneTitle } from "../../../shared/layout/PaneTitle";
import { buildRequestResolvers } from "../lib/request-resolvers";
import { RequestListSection } from "./RequestListSection";

const askedFormatter = (timeZone: string | null | undefined) =>
  new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : null),
  });

/**
 * The whole request, the right pane of the split view on an open iPhone Duo:
 * what answering it does (the web's words, from the request itself) and when
 * it was asked, its card with the answers, then who works the shifts it is
 * about. The list beside it only names each request.
 */
export function RequestDetail({
  request,
  heading,
  card,
  viewerEmpId,
  now,
  timeZone,
}: {
  request: MobileShiftRequest;
  /** Who asked and what, its kind and status above. */
  heading: { title: string; eyebrow?: string; subtitle: string };
  /** The request's card, answers included. */
  card: ReactNode;
  viewerEmpId: string | null;
  now: Date;
  timeZone: string | null | undefined;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const text = useMemo(() => {
    const formatter = askedFormatter(timeZone);
    return describeRequestForViewer({
      request,
      viewerEmpId,
      resolvers: buildRequestResolvers(request, bootstrap),
      formatAsked: (date) => formatter.format(date),
    });
  }, [request, viewerEmpId, bootstrap, timeZone]);
  const days = useMemo(() => requestDays(request), [request]);

  return (
    <View style={styles.page}>
      <View style={styles.heading}>
        <PaneTitle eyebrow={heading.eyebrow} title={heading.title} />
        <AppText tone="secondary" variant="body">
          {heading.subtitle}
        </AppText>
      </View>
      {text ? (
        <View style={styles.outcome}>
          {text.body ? <AppText variant="body">{text.body}</AppText> : null}
          <AppText tone="secondary" variant="meta">
            {text.asked}
          </AppText>
        </View>
      ) : null}
      {card}
      {days.map((day) => (
        <ShiftRoster
          date={day.date}
          key={day.date}
          now={now}
          shifts={day.shifts}
          timeZone={timeZone}
        />
      ))}
    </View>
  );
}

/**
 * Each day the request touches and the shift on it the request is about: the
 * asker's on their date, the other person's on theirs (both when it's one day).
 */
function requestDays(request: MobileShiftRequest): { date: string; shifts: ReadonlySet<string> }[] {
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

/** A schedule cell's shift, as the day's roster groups it. */
export function shiftRosterKey(
  state: ScheduleCellState,
  presentation: ResolvedSchedulePresentation,
): string | null {
  const cell = { state, presentation } as Parameters<typeof getScheduleEntryCategoryKey>[0];
  return getScheduleEntryAbsenceTypeId(cell) == null ? getScheduleEntryCategoryKey(cell) : null;
}

/** Shifts on one day, with everyone working them now. */
export function ShiftRoster({
  date,
  shifts,
  now,
  timeZone,
}: {
  date: string;
  shifts: ReadonlySet<string>;
  now: Date;
  timeZone: string | null | undefined;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const roster = useDayRoster(date, shifts);
  if (!roster.shifts || roster.shifts.length === 0) return null;

  return (
    <RequestListSection
      title={`Working ${lowerRelativeDay(formatScheduleDayLabel(date, now, timeZone))}`}
    >
      <View style={styles.roster}>
        {roster.shifts.map((shift, index) => (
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
              <View key={`${person.employeeId}-${personIndex}`} style={styles.rosterPerson}>
                <AppText
                  numberOfLines={1}
                  style={styles.rosterName}
                  tone="secondary"
                  variant="body"
                >
                  {person.name}
                </AppText>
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

/** "Today, Dec 6" reads "today, Dec 6" after a verb; a weekday keeps its capital. */
function lowerRelativeDay(label: string): string {
  return /^(Today|Tomorrow|Yesterday)\b/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}

function createStyles(mobileColors: MobileColors) {
  return StyleSheet.create({
    page: {
      gap: mobileSpace.lg,
    },
    heading: {
      gap: mobileSpace.xs,
    },
    outcome: {
      gap: mobileSpace.xs,
      backgroundColor: mobileColors.brandSoft,
      borderRadius: mobileRadii.control,
      padding: mobileSpace.lg,
    },
    roster: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      overflow: "hidden",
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
      alignItems: "baseline",
      flexDirection: "row",
      gap: mobileSpace.sm,
      justifyContent: "space-between",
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
