import type {
  MobileOpenShift,
  MobileShiftRequest,
  ResolvedSchedulePresentation,
  ScheduleCellState,
} from "@dubgrid/contracts";
import {
  describeShiftRequest,
  describeShiftRequestBanner,
  describeShiftRequestHistory,
  describeShiftRequestMark,
  shiftRequestEventsFromRequest,
} from "@dubgrid/domain";
import { formatScheduleDayLabel } from "@dubgrid/schedule-core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { AvatarStack } from "../../../shared/components/AvatarStack";
import { Chip } from "../../../shared/components/Chip";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { SheetCloseButton } from "../../../shared/components/SheetBar";
import { RevealSheet } from "../../../shared/components/RevealSheet";
import { useRevealProgress } from "../../../shared/components/reveal-sheet";
import { formatStaffNeeded } from "../../../shared/lib/staff-needed";
import { getNameInitials } from "../../../shared/lib/name-initials";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { getSplitShiftSegmentsFromPresentation } from "../../schedule/lib/schedule";
import { useWorkingShifts, type RequestDay, type WorkingDay } from "../hooks/useWorkingShifts";
import { facesGiveWay } from "../lib/faces-give-way";
import { requestDays, shiftRosterKey } from "../lib/request-parties";
import {
  getPresentationFocusAreaName,
  getPresentationShiftLabel,
  getPresentationTimeRange,
} from "../lib/request-shift-label";
import { ManagerNote } from "./ManagerNote";
import { RequestCardActions, type RequestCardAction } from "./RequestCardActions";
import { describeRequestRowState } from "./RequestRow";
import { RequestMarkBadge } from "./RequestMarkBadge";
import { RequestStatusBanner } from "./RequestStatusBanner";
import { lowerFirst } from "./RequestTicket";
import { AppIcon } from "../../../shared/components/AppIcon";

const ASKER_FACE_SIZE = 48;
const STACK_FACE_SIZE = 30;
const RECEIPT_FACE_SIZE = 44;
const PERSON_FACE_SIZE = 36;
/** Holds three faces and a count, so the label beside them doesn't move. */
const STACK_WIDTH = 108;

export type RequestSheetItem =
  | { kind: "request"; request: MobileShiftRequest }
  | { kind: "open_shift"; openShift: MobileOpenShift };

type ShiftLine = {
  key: string;
  title: string;
  detail: string | null;
  /** The absence it would become, on a line of its own. */
  absence: string | null;
  day: string;
  time: string | null;
};

type SheetProps = {
  /** The request to show; null closes the sheet. */
  item: RequestSheetItem | null;
  /** The answers it offers the reader, at its foot. */
  actions: ReadonlyArray<RequestCardAction>;
  linkedEmployeeId: string | null;
  viewerCanApprove: boolean;
  /** False where the organization lets pickups and swaps go on the schedule by themselves. */
  approvalRequired?: boolean;
  absenceName: string | null;
  now: Date;
  timeZone: string | null | undefined;
  onDismiss: () => void;
};

/**
 * One request over the list it came from: who asked, its shifts and the
 * answers. Pulled up, or its working row tapped, it opens into everyone else
 * working that day while the answers stay at its foot (owner, 2026-12-21).
 */
export function RequestSheet({ item, actions, absenceName, ...props }: SheetProps) {
  // The last one stays drawn while the sheet slides away.
  const [shown, setShown] = useState({ item, actions, absenceName });
  if (
    item &&
    (item !== shown.item || actions !== shown.actions || absenceName !== shown.absenceName)
  ) {
    setShown({ item, actions, absenceName });
  }
  if (!shown.item) return null;
  return (
    <OpenRequestSheet
      {...props}
      absenceName={shown.absenceName}
      actions={shown.actions}
      item={shown.item}
      visible={item !== null}
    />
  );
}

function OpenRequestSheet({
  item,
  visible,
  actions,
  linkedEmployeeId,
  viewerCanApprove,
  approvalRequired,
  absenceName,
  now,
  timeZone,
  onDismiss,
}: Omit<SheetProps, "item"> & { item: RequestSheetItem; visible: boolean }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [isOpen, setIsOpen] = useState(false);
  const itemId = item.kind === "request" ? item.request.id : item.openShift.id;
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (visible && !wasVisible.current) setIsOpen(false);
    wasVisible.current = visible;
  }, [visible, itemId]);

  const past = item.kind === "request" && isPastRequest(item.request);
  const days = useMemo(() => (past ? [] : daysOf(item)), [item, past]);
  const partyIds = useMemo(
    () =>
      new Set(
        item.kind === "request"
          ? [item.request.requesterEmpId, item.request.targetEmpId].filter((id) => id != null)
          : [],
      ),
    [item],
  );
  const working = useWorkingShifts(days, partyIds);
  const people = useMemo(() => peopleOf(working.days ?? []), [working.days]);
  const day = (date: string) => formatScheduleDayLabel(date, now, timeZone);

  if (past && item.kind === "request") {
    return (
      <RevealSheet
        accessibilityLabel="Close request"
        body={null}
        header={
          <PastRequestReceipt
            absenceName={absenceName}
            day={day}
            linkedEmployeeId={linkedEmployeeId}
            request={item.request}
            timeZone={timeZone}
          />
        }
        open={false}
        visible={visible}
        onDismiss={onDismiss}
        onOpenChange={() => undefined}
      />
    );
  }

  return (
    <RevealSheet
      accessibilityLabel="Close request"
      body={
        people.length > 0 ? (
          <WorkingList
            day={day}
            days={working.days ?? []}
            linkedEmployeeId={linkedEmployeeId}
            namesDay={days.length > 1}
          />
        ) : null
      }
      footer={actions.length > 0 ? <RequestCardActions actions={actions} /> : undefined}
      header={
        <View style={styles.header}>
          {item.kind === "request" ? (
            <RequestSummary
              absenceName={absenceName}
              answerable={actions.some((action) => action.emphasis === "primary")}
              day={day}
              linkedEmployeeId={linkedEmployeeId}
              request={item.request}
              viewerCanApprove={viewerCanApprove}
              approvalRequired={approvalRequired}
            />
          ) : (
            <OpenShiftSummary day={day} openShift={item.openShift} />
          )}
          {!working.hidden ? (
            <WorkingRow
              scope={workingScope(item, days)}
              open={isOpen}
              people={working.days === null ? null : people}
              onPress={() => setIsOpen((open) => !open)}
            />
          ) : null}
        </View>
      }
      open={isOpen && people.length > 0}
      visible={visible}
      onDismiss={onDismiss}
      onOpenChange={setIsOpen}
    />
  );
}

/**
 * One request with room to show it all, the right pane on an open iPhone Duo
 * and a request's own page: the sheet's card with who else works its shifts
 * always open under it (owner, 2026-12-26). Its answers sit at the page's foot.
 */
export function RequestPane(props: Omit<RequestPaneViewProps, "working">) {
  const { item } = props;
  const days = useMemo(() => daysOf(item), [item]);
  const partyIds = useMemo(
    () =>
      new Set(
        item.kind === "request"
          ? [item.request.requesterEmpId, item.request.targetEmpId].filter((id) => id != null)
          : [],
      ),
    [item],
  );
  const working = useWorkingShifts(days, partyIds);
  return <RequestPaneView {...props} working={working} />;
}

type RequestPaneViewProps = {
  item: RequestSheetItem;
  /** Whether the foot offers an answer; then it already says who the request waits on. */
  answerable: boolean;
  linkedEmployeeId: string | null;
  viewerCanApprove: boolean;
  approvalRequired?: boolean;
  absenceName: string | null;
  now: Date;
  timeZone: string | null | undefined;
  /** Null days while they load; hidden for someone who can't see the team's schedule. */
  working: { days: readonly WorkingDay[] | null; hidden: boolean };
};

// Exported for the first-run tour, which shows it with a sample team.
export function RequestPaneView({
  item,
  answerable,
  linkedEmployeeId,
  viewerCanApprove,
  approvalRequired,
  absenceName,
  now,
  timeZone,
  working,
}: RequestPaneViewProps) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const day = (date: string) => formatScheduleDayLabel(date, now, timeZone);
  const scope = workingScope(item, daysOf(item));
  const people = working.days ? peopleOf(working.days) : null;
  return (
    <View style={styles.pane}>
      <View style={styles.header}>
        {item.kind === "request" ? (
          <RequestSummary
            absenceName={absenceName}
            answerable={answerable}
            approvalRequired={approvalRequired}
            day={day}
            linkedEmployeeId={linkedEmployeeId}
            request={item.request}
            viewerCanApprove={viewerCanApprove}
          />
        ) : (
          <OpenShiftSummary day={day} openShift={item.openShift} />
        )}
      </View>
      {working.hidden ? null : (
        <View style={styles.paneWorking}>
          <Text accessibilityRole="header" style={styles.sentence}>
            {people ? workingLabel(people.length, scope) : "Who's working"}
          </Text>
          {working.days && people && people.length > 0 ? (
            <WorkingList
              day={day}
              days={working.days}
              linkedEmployeeId={linkedEmployeeId}
              namesDay={working.days.length > 1}
              style={styles.paneList}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

function daysOf(item: RequestSheetItem): RequestDay[] {
  if (item.kind === "request") return requestDays(item.request);
  const { date, state, presentation } = item.openShift;
  const key = shiftRosterKey(state, presentation);
  return [{ date, shifts: new Set(key ? [key] : []) }];
}

function peopleOf(days: readonly WorkingDay[]) {
  const people = new Map<string, WorkingDay["shifts"][number]["people"][number]>();
  for (const { shifts } of days) {
    for (const shift of shifts) {
      for (const person of shift.people) people.set(person.employeeId, person);
    }
  }
  return [...people.values()];
}

function RequestSummary({
  request,
  linkedEmployeeId,
  viewerCanApprove,
  approvalRequired,
  absenceName,
  answerable,
  day,
}: {
  request: MobileShiftRequest;
  linkedEmployeeId: string | null;
  viewerCanApprove: boolean;
  /** False where the organization lets pickups and swaps go on the schedule by themselves. */
  approvalRequired?: boolean;
  absenceName: string | null;
  answerable: boolean;
  day: (date: string) => string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const shifts = requestShiftLines(request, copy, absenceName, day);
  return (
    <>
      <View style={styles.who}>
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
        <View style={styles.whoText}>
          <Text accessibilityRole="header" style={styles.name}>
            {copy.title}
          </Text>
          <Text style={styles.sentence}>{lowerFirst(copy.subtitle)}</Text>
        </View>
        <SheetCloseButton />
      </View>
      {/* With an answer at the foot, the buttons already say who it waits on.
        Cancel request alone doesn't. */}
      {answerable ? null : (
        <RequestStatusBanner
          banner={describeShiftRequestBanner(request, {
            employeeId: linkedEmployeeId,
            canApprove: viewerCanApprove,
            approvalRequired,
          })}
        />
      )}
      <ShiftLines lines={shifts} />
      <ManagerNote request={request} />
    </>
  );
}

/** A request's shifts, both people's on a swap. */
function requestShiftLines(
  request: MobileShiftRequest,
  copy: ReturnType<typeof describeShiftRequest>,
  absenceName: string | null,
  day: (date: string) => string,
): ShiftLine[] {
  const isSwap = request.type === "swap" && request.targetName != null;
  return [
    ...shiftLines({
      absenceName,
      date: request.requesterShiftDate,
      day,
      owner: isSwap ? copy.requesterShiftLabel : null,
      presentation: request.requesterPresentation,
      state: request.requesterState,
    }),
    ...(isSwap && request.targetShiftDate
      ? shiftLines({
          absenceName: null,
          date: request.targetShiftDate,
          day,
          owner: copy.targetShiftLabel,
          presentation: request.targetPresentation ?? null,
          state: request.targetState ?? null,
        })
      : []),
  ];
}

/** A finished request is a record: who works its shifts isn't what it changed. */
export function isPastRequest(request: MobileShiftRequest): boolean {
  return request.status !== "open" && request.status !== "pending_approval";
}

/**
 * A finished request as a short receipt (owner, 2026-12-21, direction A): who
 * asked what and how it ended, its shifts, each step with when, and the
 * decider's note. Nothing to answer and nothing to pull up. The sheet holds it
 * on the phone; the open iPhone Duo's pane and the request's page hold it too.
 */
export function PastRequestReceipt({
  request,
  linkedEmployeeId,
  absenceName,
  day,
  timeZone,
}: {
  request: MobileShiftRequest;
  linkedEmployeeId: string | null;
  absenceName: string | null;
  day: (date: string) => string;
  timeZone: string | null | undefined;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const outcome = describeRequestRowState(request, {
    needsYou: false,
    employeeId: linkedEmployeeId,
  });
  const steps = describeShiftRequestHistory(
    request,
    request.history?.length ? request.history : shiftRequestEventsFromRequest(request),
    linkedEmployeeId,
    timeZone,
  );
  return (
    <View style={styles.header}>
      <View style={styles.receiptHead}>
        <PersonAvatar
          avatarColor={request.requesterAvatarColor}
          id={request.requesterEmpId}
          name={request.requesterName}
          size={RECEIPT_FACE_SIZE}
        >
          <RequestMarkBadge
            faceSize={RECEIPT_FACE_SIZE}
            ground={mobileColors.background}
            mark={describeShiftRequestMark(request)}
          />
        </PersonAvatar>
        <Text accessibilityRole="header" style={styles.receiptTitle}>
          {`${copy.title} ${lowerFirst(copy.subtitle)}`}
        </Text>
        <Chip label={outcome.label} tone={outcome.tone === "success" ? "success" : "neutral"} />
        <SheetCloseButton />
      </View>
      <ShiftLines lines={requestShiftLines(request, copy, absenceName, day)} />
      <View style={styles.steps}>
        {steps.map((step, index) => (
          <View key={`${index}-${step.title}`} accessible style={styles.step}>
            <View style={styles.stepMark}>
              <View
                style={[
                  styles.stepDot,
                  {
                    backgroundColor: step.changedShifts
                      ? mobileColors.successText
                      : mobileColors.textSubtle,
                  },
                ]}
              />
              {index < steps.length - 1 ? <View style={styles.stepLine} /> : null}
            </View>
            <View style={styles.stepText}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.shiftDetail}>{step.when}</Text>
            </View>
          </View>
        ))}
      </View>
      <ManagerNote request={request} />
    </View>
  );
}

function OpenShiftSummary({
  openShift,
  day,
}: {
  openShift: MobileOpenShift;
  day: (date: string) => string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <>
      <View style={styles.who}>
        <View style={styles.whoText}>
          <Text accessibilityRole="header" style={styles.name}>
            Open shift
          </Text>
          <Text style={styles.sentence}>{formatStaffNeeded(openShift.needed)}</Text>
        </View>
        <SheetCloseButton />
      </View>
      <ShiftLines
        lines={shiftLines({
          absenceName: null,
          date: openShift.date,
          day,
          owner: null,
          presentation: openShift.presentation,
          state: openShift.state,
        })}
      />
      {openShift.canVolunteer === false ? (
        <Text style={styles.noteText}>
          {openShift.volunteerBlockReason ?? "You can't claim this shift right now."}
        </Text>
      ) : null}
    </>
  );
}

/** A shift as the sheet reads it; a split shift gives each part its own line. */
export function shiftLines({
  date,
  owner,
  presentation,
  state,
  absenceName,
  day,
}: {
  date: string;
  /** "Ruth Adler's shift", when the request holds two people's. */
  owner: string | null;
  presentation: ResolvedSchedulePresentation | null;
  state: ScheduleCellState | null;
  absenceName: string | null;
  day: (date: string) => string;
}): ShiftLine[] {
  const owned = (shift: string) => (owner ? owner.replace(/shift$/, shift) : shift);
  const job = (segment: { jobName?: string | null; isMentored?: boolean } | undefined) => [
    segment?.jobName ?? null,
    segment?.isMentored ? "Mentored" : null,
  ];
  const detail = (...parts: Array<string | null | undefined>) =>
    parts.filter(Boolean).join(" · ") || null;
  const parts = getSplitShiftSegmentsFromPresentation(presentation, state);
  if (parts.length > 1) {
    return parts.map((part, index) => ({
      key: `${date}-${owner}-${index}`,
      title: owned(part.shiftName ?? "Shift"),
      detail: detail(...job(part), part.displayFocusAreaName),
      absence: index === 0 ? absenceName : null,
      day: index === 0 ? day(date) : "",
      time: getPresentationTimeRange(
        { ...presentation!, segments: [part] } as ResolvedSchedulePresentation,
        null,
        date,
      ),
    }));
  }
  return [
    {
      key: `${date}-${owner}`,
      title: owned(getPresentationShiftLabel(presentation)),
      detail: detail(
        ...job(presentation?.segments?.[0]),
        getPresentationFocusAreaName(presentation),
      ),
      absence: absenceName,
      day: day(date),
      time: getPresentationTimeRange(presentation, state, date),
    },
  ];
}

function ShiftLines({ lines }: { lines: readonly ShiftLine[] }) {
  // At large text the day beside the shift would squeeze it.
  const stacked = useWindowDimensions().fontScale > 1.3;
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View>
      {lines.map((shift) => (
        <View key={shift.key} accessible style={[styles.shift, stacked && styles.shiftStacked]}>
          <View style={styles.shiftWhat}>
            <Text style={styles.shiftTitle}>{shift.title}</Text>
            {shift.detail ? <Text style={styles.shiftDetail}>{shift.detail}</Text> : null}
            {shift.absence ? <Text style={styles.shiftDetail}>{shift.absence}</Text> : null}
          </View>
          <View style={[styles.shiftWhen, stacked && styles.shiftWhenStacked]}>
            {shift.day ? <Text style={styles.shiftDay}>{shift.day}</Text> : null}
            {shift.time ? <Text style={styles.shiftDetail}>{shift.time}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Whose work the row counts: the request's shift, both shifts of a swap, or
 * the whole day when its shift can't be told. An open shift names nobody, so
 * has no "others".
 */
type WorkingScope = "shift" | "shifts" | "day" | "open-shift";

function workingLabel(count: number, scope: WorkingScope): string {
  if (scope === "open-shift")
    return count === 0 ? "Nobody on this shift yet" : `${count} on this shift`;
  const where =
    scope === "shifts" ? "on these shifts" : scope === "shift" ? "on this shift" : "working";
  if (count === 0) return `Nobody else ${where}`;
  return `${count} ${count === 1 ? "other" : "others"} ${where}`;
}

function workingScope(item: RequestSheetItem, days: readonly RequestDay[]): WorkingScope {
  if (item.kind === "open_shift") return "open-shift";
  const shifts = days.reduce((count, day) => count + day.shifts.size, 0);
  return shifts === 0 ? "day" : shifts === 1 ? "shift" : "shifts";
}

/** The faces of who else works the request's shifts, which open into the list below. */
function WorkingRow({
  people,
  open,
  scope,
  onPress,
}: {
  /** Null while the day loads. */
  people: readonly { employeeId: string; name: string; avatarColor: number | null }[] | null;
  open: boolean;
  scope: WorkingScope;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const progress = useRevealProgress();
  const stackStyle = useAnimatedStyle(() => {
    const { opacity, space } = facesGiveWay(progress?.value ?? 0);
    return { opacity, width: STACK_WIDTH * space };
  });
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(progress?.value ?? 0) * 180}deg` }],
  }));
  const count = people?.length ?? 0;
  const label = people ? workingLabel(count, scope) : "Who's working";
  if (people && count === 0) {
    return (
      <View style={styles.working}>
        <Text style={styles.sentence}>{label}</Text>
      </View>
    );
  }
  return (
    <PressableRow
      accessibilityLabel={`${label}, ${open ? "hide" : "show"} the list`}
      disabled={people === null}
      style={styles.working}
      onPress={onPress}
    >
      {people ? (
        <Animated.View
          // The faces overlap, so they fade as one picture, not each through the next.
          needsOffscreenAlphaCompositing
          style={stackStyle}
        >
          <AvatarStack
            fold={progress ? { progress, distance: STACK_WIDTH } : undefined}
            ground={mobileColors.background}
            people={people.map((person) => ({
              id: person.employeeId,
              initials: getNameInitials(person.name),
              avatarColor: person.avatarColor,
            }))}
            size={STACK_FACE_SIZE}
          />
        </Animated.View>
      ) : null}
      <Text numberOfLines={1} style={styles.workingLabel}>
        {label}
      </Text>
      <Animated.View style={chevronStyle}>
        <AppIcon color={mobileColors.textSubtle} name="up" size={20} />
      </Animated.View>
    </PressableRow>
  );
}

function WorkingList({
  days,
  day,
  namesDay,
  linkedEmployeeId,
  style,
}: {
  linkedEmployeeId: string | null;
  days: readonly WorkingDay[];
  day: (date: string) => string;
  namesDay: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View style={[styles.list, style]}>
      {days.flatMap(({ date, shifts }) =>
        shifts.map((shift) => (
          <View key={`${date}-${shift.key}`}>
            <View style={styles.listHeading}>
              <Text accessibilityRole="header" style={styles.listTitle}>
                {namesDay ? `${day(date)} · ${shift.title}` : shift.title}
              </Text>
              {shift.time ? <Text style={styles.listAside}>{shift.time}</Text> : null}
            </View>
            {shift.people.map((person) => (
              <View key={person.employeeId} accessible style={styles.person}>
                <PersonAvatar
                  avatarColor={person.avatarColor}
                  id={person.employeeId}
                  name={person.name}
                  size={PERSON_FACE_SIZE}
                />
                <Text style={styles.personName}>
                  {person.employeeId === linkedEmployeeId ? "You" : person.name}
                </Text>
                <View style={styles.personAside}>
                  {person.focusArea ? (
                    <Text style={styles.listAside}>{person.focusArea}</Text>
                  ) : null}
                  {person.time ? <Text style={styles.listAside}>{person.time}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        )),
      )}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    header: {
      gap: mobileSpace.md,
    },
    pane: {
      gap: mobileSpace.md,
    },
    paneWorking: {
      gap: mobileSpace.sm,
      paddingTop: mobileSpace.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.border,
    },
    // On a page the list sits on the page's own gutter, not the sheet's.
    paneList: {
      paddingHorizontal: 0,
    },
    who: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    whoText: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    sentence: {
      ...mobileText.rowTitle,
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textSecondary,
    },
    shift: {
      flexDirection: "row",
      justifyContent: "space-between",
      columnGap: mobileSpace.md,
      paddingVertical: mobileSpace.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.border,
    },
    shiftStacked: {
      flexDirection: "column",
    },
    shiftWhat: {
      flexShrink: 1,
      minWidth: 0,
    },
    shiftWhen: {
      flexShrink: 0,
      alignItems: "flex-end",
    },
    shiftWhenStacked: {
      alignItems: "flex-start",
    },
    shiftTitle: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    shiftDay: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textPrimary,
    },
    shiftDetail: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    receiptHead: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.md,
    },
    receiptTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      flex: 1,
      minWidth: 0,
      paddingTop: mobileSpace.xs,
      color: mobileColors.textPrimary,
    },
    steps: {
      paddingTop: mobileSpace.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.border,
    },
    step: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    stepMark: {
      width: 10,
      alignItems: "center",
    },
    stepDot: {
      width: 10,
      height: 10,
      marginTop: mobileSpace.sm,
      borderRadius: 5,
    },
    stepLine: {
      flex: 1,
      width: 2,
      marginTop: mobileSpace.xs,
      backgroundColor: mobileColors.border,
    },
    stepText: {
      flex: 1,
      minWidth: 0,
      paddingBottom: mobileSpace.md,
    },
    stepTitle: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textPrimary,
    },
    noteText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    working: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 58,
      marginHorizontal: -mobileSpace.xl,
      marginTop: -mobileSpace.md,
      paddingHorizontal: mobileSpace.xl,
    },
    workingLabel: {
      ...mobileTextWeighted("rowTitle", "medium"),
      flex: 1,
      color: mobileColors.textPrimary,
    },
    list: {
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.xl,
      paddingBottom: mobileSpace.lg,
    },
    listHeading: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    listTitle: {
      ...mobileTextWeighted("body", "semibold"),
      flexShrink: 1,
      color: mobileColors.textPrimary,
    },
    listAside: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    person: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      minHeight: 52,
    },
    personName: {
      ...mobileTextWeighted("rowTitle", "regular"),
      flex: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
    personAside: {
      alignItems: "flex-end",
      flexShrink: 1,
    },
  });
