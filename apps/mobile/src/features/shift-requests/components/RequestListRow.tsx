import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import {
  describeShiftRequest,
  describeShiftRequestMark,
  soonestShiftDate,
  type ShiftRequestMark,
} from "@dubgrid/domain";
import { formatScheduleDateLabel, formatScheduleDayReference } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { Chip } from "../../../shared/components/Chip";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { getScreenGutter } from "../../../shared/components/screen-layout";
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
import {
  getPresentationFocusAreaName,
  getPresentationShiftLabel,
} from "../lib/request-shift-label";
import { describeRequestRowState } from "./RequestRow";
import { RequestMarkBadge } from "./RequestMarkBadge";
import { getRequestInitials } from "./RequestTicket";

export const REQUEST_LIST_FACE_SIZE = 36;

const KIND_LABEL: Record<MobileShiftRequest["type"], string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

type RowState = ReturnType<typeof describeRequestRowState>;
type RowContent = {
  title: string;
  /** What was asked and for which shift, on one quiet line. */
  detail: string;
  state: RowState | null;
};
type RowProps = {
  todayDate: string;
  selected?: boolean;
  /** The title line's end: its date, or its time under a heading that is one. */
  when: string | null;
  /** Off on a page that already says it: every row of Open shifts is open. */
  showsState?: boolean;
  /** The asker's face, where only a few rows lead the page. */
  showsFace?: boolean;
  /** Past requests: the outcome as a pill beside the title, in the date's place. */
  outcomePill?: boolean;
  onPress: () => void;
};

const line = (...parts: Array<string | null>) => parts.filter(Boolean).join(" · ");

/** What a request's row says, in the web list's words. */
export function describeRequestListRow(
  request: MobileShiftRequest,
  {
    linkedEmployeeId,
    needsYou,
    todayDate,
    absenceName = null,
    isPast = false,
    showsArea = true,
    showsState = true,
  }: {
    linkedEmployeeId: string | null;
    /** It waits on the reader to answer or approve it. */
    needsYou: boolean;
    todayDate: string;
    absenceName?: string | null;
    /** Its row's date is when it was answered, so the line names its shift's day. */
    isPast?: boolean;
    showsArea?: boolean;
    showsState?: boolean;
  },
): RowContent {
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const isSwap = request.type === "swap" && request.targetShiftDate != null;
  const target =
    linkedEmployeeId != null && request.targetEmpId === linkedEmployeeId
      ? "You"
      : request.targetName;
  const kind = request.parentRequestId != null ? "Open shift" : KIND_LABEL[request.type];
  const date = soonestShiftDate(request);
  const own = { date: request.requesterShiftDate, presentation: request.requesterPresentation };
  const theirs = {
    date: request.targetShiftDate ?? "",
    presentation: request.targetPresentation ?? null,
  };
  // The first shift named is the one on the row's date.
  const [first, other] =
    isSwap && theirs.date === date && own.date !== date ? [theirs, own] : [own, theirs];
  const shift = getPresentationShiftLabel(first.presentation);
  const day = isPast ? `, ${formatScheduleDateLabel(date, todayDate)}` : "";
  const otherShift = getPresentationShiftLabel(other.presentation);
  return {
    title:
      target == null
        ? copy.title
        : `${copy.title} ${request.type === "swap" ? "\u2194" : "\u2192"} ${target}`,
    detail: isSwap
      ? line(
          kind,
          other.date === date
            ? `${shift} for ${otherShift}${day}`
            : `${shift}${day} for ${otherShift}, ${
                isPast
                  ? formatScheduleDateLabel(other.date, todayDate)
                  : formatScheduleDayReference(other.date, todayDate)
              }`,
        )
      : line(
          kind,
          `${shift}${day}`,
          showsArea && !isPast ? getPresentationFocusAreaName(first.presentation) : null,
          request.type === "calloff" ? absenceName : null,
        ),
    state:
      needsYou || !showsState
        ? null
        : describeRequestRowState(request, { needsYou, employeeId: linkedEmployeeId }),
  };
}

function ListRow({
  content,
  face,
  mark,
  selected = false,
  when,
  outcomePill = false,
  onPress,
}: RowProps & {
  content: RowContent;
  face?: { id: string; name: string; avatarColor: number | null | undefined } | null;
  /** Past requests: what each did, on its asker's face. */
  mark?: ShiftRequestMark | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { state } = content;
  const tone = face ? getAvatarTone(face.id, isDark, face.avatarColor) : null;

  return (
    <PressableRow
      accessibilityLabel={[content.title, outcomePill ? null : when, content.detail, state?.label]
        .filter(Boolean)
        .join(". ")}
      onPress={onPress}
      selected={selected}
      style={[styles.row, outcomePill && styles.rowTop, selected && styles.selected]}
    >
      {face && tone ? (
        <View style={styles.face}>
          <AvatarFill size={REQUEST_LIST_FACE_SIZE} tone={tone} />
          <Text
            fit="fixed"
            style={[mobileAvatarText(REQUEST_LIST_FACE_SIZE), { color: tone.textColor }]}
          >
            {getRequestInitials(face.name)}
          </Text>
          {mark ? (
            <RequestMarkBadge
              faceSize={REQUEST_LIST_FACE_SIZE}
              ground={selected ? mobileColors.selectedRowBg : mobileColors.background}
              mark={mark}
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.body}>
        <View style={[styles.titleLine, outcomePill && styles.titleLineTop]}>
          <Text style={styles.title}>{content.title}</Text>
          {outcomePill && state ? (
            <Chip label={state.label} tone={state.tone === "success" ? "success" : "neutral"} />
          ) : when ? (
            <Text style={styles.when}>{when}</Text>
          ) : null}
        </View>
        <Text style={styles.detail}>{content.detail}</Text>
        {state && !outcomePill ? (
          <Text
            style={[
              styles.state,
              {
                color: {
                  warning: mobileColors.warningText,
                  success: mobileColors.successText,
                  muted: mobileColors.textSecondary,
                }[state.tone],
              },
            ]}
          >
            {state.label}
          </Text>
        ) : null}
      </View>
    </PressableRow>
  );
}

/** A request as one plain row of a long list: who, and what they asked. */
export function RequestListRow({
  request,
  linkedEmployeeId,
  needsYou,
  isPast,
  absenceName,
  ...row
}: RowProps & {
  request: MobileShiftRequest;
  linkedEmployeeId: string | null;
  needsYou: boolean;
  isPast: boolean;
  absenceName: string | null;
}) {
  return (
    <ListRow
      {...row}
      content={describeRequestListRow(request, {
        linkedEmployeeId,
        needsYou,
        todayDate: row.todayDate,
        absenceName,
        isPast,
        // Beside a face there is room for one line, and its card names the area.
        showsArea: !row.showsFace,
        showsState: row.showsState,
      })}
      face={
        row.showsFace
          ? {
              id: request.requesterEmpId,
              name: request.requesterName,
              avatarColor: request.requesterAvatarColor,
            }
          : null
      }
      mark={row.outcomePill ? describeShiftRequestMark(request) : null}
    />
  );
}

/** An open shift as one plain row: how many it needs, its hours and where. */
export function OpenShiftListRow({ openShift, ...row }: RowProps & { openShift: MobileOpenShift }) {
  const shift = getPresentationShiftLabel(openShift.presentation);
  return (
    <ListRow
      {...row}
      content={{
        title: `${shift} needs ${openShift.needed} ${openShift.needed === 1 ? "person" : "people"}`,
        detail: line(getOpenShiftTimeRange(openShift), getOpenShiftFocusAreaName(openShift)),
        state: null,
      }}
    />
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingHorizontal: getScreenGutter(),
      paddingVertical: mobileSpace.md,
    },
    rowTop: {
      alignItems: "flex-start",
    },
    selected: splitSelectedRowStyle(mobileColors, {
      horizontal: getScreenGutter(),
      vertical: mobileSpace.md,
    }),
    face: {
      width: REQUEST_LIST_FACE_SIZE,
      height: REQUEST_LIST_FACE_SIZE,
      borderRadius: REQUEST_LIST_FACE_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    body: {
      flex: 1,
      minWidth: 0,
    },
    titleLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: mobileSpace.md,
    },
    titleLineTop: {
      alignItems: "flex-start",
      flexWrap: "nowrap",
    },
    title: {
      ...mobileText.rowTitle,
      // Long names wrap beside the date, which drops under them only when
      // large text needs more than the rest of the line.
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: "60%",
      color: mobileColors.textPrimary,
    },
    when: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    detail: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    state: {
      ...mobileTextWeighted("meta", "semibold"),
    },
  });
