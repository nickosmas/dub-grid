import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import { describeShiftRequest, soonestShiftDate } from "@dubgrid/domain";
import { formatScheduleDayReference } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AvatarFill } from "../../../shared/components/AvatarFill";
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
  /** A word at the title's end: a call-off's reason. */
  aside: string | null;
  state: RowState | null;
};
type RowProps = {
  todayDate: string;
  selected?: boolean;
  /** Off under a heading that already names the day. */
  showsDate?: boolean;
  /** Off on a page that already says it: every row of Open shifts is open. */
  showsState?: boolean;
  /** The asker's face, where only a few rows lead the page. */
  showsFace?: boolean;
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
    showsDate = true,
    showsState = true,
  }: {
    linkedEmployeeId: string | null;
    /** It waits on the reader to answer or approve it. */
    needsYou: boolean;
    todayDate: string;
    absenceName?: string | null;
    showsDate?: boolean;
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
  const day = showsDate ? formatScheduleDayReference(date, todayDate) : null;
  const otherShift = getPresentationShiftLabel(other.presentation);
  return {
    title:
      target == null
        ? copy.title
        : `${copy.title} ${request.type === "swap" ? "\u2194" : "\u2192"} ${target}`,
    detail: isSwap
      ? line(
          day,
          kind,
          `${shift} for ${otherShift}${other.date === date ? "" : `, ${formatScheduleDayReference(other.date, todayDate)}`}`,
        )
      : line(day, kind, shift, getPresentationFocusAreaName(first.presentation)),
    aside: request.type === "calloff" ? absenceName : null,
    state:
      needsYou || !showsState
        ? null
        : describeRequestRowState(request, { needsYou, employeeId: linkedEmployeeId }),
  };
}

function ListRow({
  content,
  face,
  selected = false,
  onPress,
}: RowProps & {
  content: RowContent;
  face?: { id: string; name: string; avatarColor: number | null | undefined } | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { state } = content;
  const tone = face ? getAvatarTone(face.id, isDark, face.avatarColor) : null;

  return (
    <PressableRow
      accessibilityLabel={[content.title, content.detail, content.aside, state?.label]
        .filter(Boolean)
        .join(". ")}
      onPress={onPress}
      selected={selected}
      style={[styles.row, selected && styles.selected]}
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
        </View>
      ) : null}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text style={styles.title}>{content.title}</Text>
          {content.aside ? <Text style={styles.aside}>{content.aside}</Text> : null}
        </View>
        <Text style={styles.detail}>{content.detail}</Text>
        {state ? (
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
  absenceName,
  ...row
}: RowProps & {
  request: MobileShiftRequest;
  linkedEmployeeId: string | null;
  needsYou: boolean;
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
        showsDate: row.showsDate,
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
    />
  );
}

/** An open shift as one plain row: how many it needs, when and where. */
export function OpenShiftListRow({ openShift, ...row }: RowProps & { openShift: MobileOpenShift }) {
  const shift = getPresentationShiftLabel(openShift.presentation);
  return (
    <ListRow
      {...row}
      content={{
        title: `${shift} needs ${openShift.needed} ${openShift.needed === 1 ? "person" : "people"}`,
        detail: line(
          row.showsDate === false
            ? null
            : formatScheduleDayReference(openShift.date, row.todayDate),
          getOpenShiftTimeRange(openShift),
          getOpenShiftFocusAreaName(openShift),
        ),
        aside: null,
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
    title: {
      ...mobileText.rowTitle,
      flexShrink: 1,
      color: mobileColors.textPrimary,
    },
    aside: {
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
