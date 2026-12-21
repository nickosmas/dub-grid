import Ionicons from "@expo/vector-icons/Ionicons";
import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import {
  describeShiftRequest,
  describeShiftRequestPill,
  describeShiftRequestWaitingOn,
} from "@dubgrid/domain";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { getAvatarTone } from "../../../shared/lib/avatar-tone";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  getOpenShiftFocusAreaName,
  getOpenShiftTimeRange,
} from "../../schedule/lib/openShiftPresentation";
import { formatRequestRowDay, getPresentationShiftLabel } from "../lib/request-shift-label";
import { getRequestInitials, lowerFirst } from "./RequestTicket";

export const REQUEST_ROW_AVATAR_SIZE = 26;

type RowState = { label: string; tone: "warning" | "success" | "muted" };

/** Where a request stands: what it waits on, or what came of it. */
export function describeRequestRowState(
  request: MobileShiftRequest,
  viewer: { needsYou: boolean; employeeId: string | null },
): RowState {
  if (request.status !== "open" && request.status !== "pending_approval") {
    return {
      label: describeShiftRequestPill(request.type, request.status).label.split(" · ").at(-1)!,
      tone: request.status === "approved" ? "success" : "muted",
    };
  }
  if (viewer.needsYou) return { label: "Needs you", tone: "warning" };
  if (
    request.status === "open" &&
    request.targetEmpId == null &&
    request.requesterEmpId !== viewer.employeeId
  ) {
    return { label: "Open", tone: "warning" };
  }
  return { label: describeShiftRequestWaitingOn(request), tone: "warning" };
}

function Row({
  avatar,
  name,
  sentence,
  lines,
  state,
  selected,
  chevron,
  onPress,
}: {
  avatar: ReactNode;
  name: string;
  sentence: string;
  lines: string[];
  state: RowState;
  selected: boolean;
  chevron: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const stateColor = {
    warning: mobileColors.warningText,
    success: mobileColors.successText,
    muted: mobileColors.textSecondary,
  }[state.tone];

  return (
    <PressableRow
      accessibilityLabel={[`${name} ${sentence}`, ...lines, state.label].join(". ")}
      onPress={onPress}
      selected={selected}
      style={[styles.row, selected && styles.rowSelected]}
    >
      {avatar}
      <View style={styles.body}>
        <Text style={styles.sentence}>
          <Text style={styles.name}>{name}</Text> {sentence}
        </Text>
        {lines.map((line, index) => (
          <Text key={index} style={styles.line}>
            {line}
          </Text>
        ))}
        <Text style={[styles.state, { color: stateColor }]}>{state.label}</Text>
      </View>
      {chevron ? (
        <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
      ) : null}
    </PressableRow>
  );
}

/** A request as one row of a grouped list, opening the whole request. */
export function RequestRow({
  request,
  linkedEmployeeId,
  needsYou,
  absenceName = null,
  now,
  timeZone,
  selected = false,
  chevron = true,
  onPress,
}: {
  request: MobileShiftRequest;
  linkedEmployeeId: string | null;
  /** It waits on the reader to answer or approve it. */
  needsYou: boolean;
  absenceName?: string | null;
  now: Date;
  timeZone: string | null | undefined;
  selected?: boolean;
  /** Off in a split view, where a row picks what shows beside it. */
  chevron?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const tone = getAvatarTone(request.requesterEmpId, isDark, request.requesterAvatarColor);
  const day = (date: string) => formatRequestRowDay(date, now, timeZone);
  const lines = [
    [
      getPresentationShiftLabel(request.requesterPresentation),
      day(request.requesterShiftDate),
      absenceName,
    ]
      .filter(Boolean)
      .join(" · "),
    ...(request.type === "swap" && request.targetShiftDate
      ? [
          `for ${getPresentationShiftLabel(request.targetPresentation ?? null)} · ${day(request.targetShiftDate)}`,
        ]
      : []),
  ];

  return (
    <Row
      avatar={
        <View style={styles.avatar}>
          <AvatarFill size={REQUEST_ROW_AVATAR_SIZE} tone={tone} />
          <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
            {getRequestInitials(request.requesterName)}
          </Text>
        </View>
      }
      chevron={chevron}
      lines={lines}
      name={copy.title}
      selected={selected}
      sentence={lowerFirst(copy.subtitle)}
      state={describeRequestRowState(request, { needsYou, employeeId: linkedEmployeeId })}
      onPress={onPress}
    />
  );
}

/** An open shift as one row: the shift, how many it needs, and when. */
export function OpenShiftRow({
  openShift,
  now,
  timeZone,
  selected = false,
  chevron = true,
  onPress,
}: {
  openShift: MobileOpenShift;
  now: Date;
  timeZone: string | null | undefined;
  selected?: boolean;
  chevron?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <Row
      avatar={
        <View style={[styles.avatar, styles.openAvatar]}>
          <Ionicons color={mobileColors.textSecondary} name="person-outline" size={14} />
        </View>
      }
      chevron={chevron}
      lines={[
        [getOpenShiftFocusAreaName(openShift), formatRequestRowDay(openShift.date, now, timeZone)]
          .filter(Boolean)
          .join(" · "),
        ...[getOpenShiftTimeRange(openShift)].filter((time) => time != null),
      ]}
      name={getPresentationShiftLabel(openShift.presentation)}
      selected={selected}
      sentence={`needs ${openShift.needed} ${openShift.needed === 1 ? "person" : "people"}`}
      state={{ label: "Open", tone: "warning" }}
      onPress={onPress}
    />
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    rowSelected: splitSelectedRowStyle(mobileColors, {
      horizontal: mobileSpace.lg,
      vertical: mobileSpace.md,
    }),
    avatar: {
      width: REQUEST_ROW_AVATAR_SIZE,
      height: REQUEST_ROW_AVATAR_SIZE,
      borderRadius: REQUEST_ROW_AVATAR_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    openAvatar: {
      backgroundColor: mobileColors.surfaceSecondary,
    },
    avatarText: {
      ...mobileAvatarText(REQUEST_ROW_AVATAR_SIZE),
    },
    body: {
      flex: 1,
      minWidth: 0,
    },
    sentence: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    name: {
      ...mobileText.bodyStrong,
      color: mobileColors.textPrimary,
    },
    line: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    state: {
      ...mobileTextWeighted("meta", "semibold"),
    },
  });
