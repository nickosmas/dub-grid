import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import {
  describeOwnShiftRequest,
  describeShiftRequest,
  describeShiftRequestMark,
  soonestShiftDate,
  type RequestSectionKey,
  type ShiftRequestMark,
} from "@dubgrid/domain";
import { formatScheduleDateLabel } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Chip } from "../../../shared/components/Chip";
import { InlineSwapMark } from "../../../shared/components/InlineSwapMark";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { PressableRow } from "../../../shared/components/PressableRow";
import { formatStaffNeeded } from "../../../shared/lib/staff-needed";
import { Text } from "../../../shared/components/Text";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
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
import { requestKindLabel } from "../lib/request-type";
import { describeRequestRowState } from "./RequestRow";
import { RequestMarkBadge } from "./RequestMarkBadge";

export const REQUEST_LIST_FACE_SIZE = 36;

type RowState = ReturnType<typeof describeRequestRowState>;
type RowContent = {
  title: string;
  /** The other person on a swap, named after the swap symbol. */
  swapsWith: string | null;
  /** What was asked and for which shift, on one quiet line. */
  detail: string;
  state: RowState | null;
};
type RowProps = {
  todayDate: string;
  selected?: boolean;
  /** The title line's end: its date, or its time under a heading that is one. */
  when: string | null;
  /**
   * The section whose heading the row sits under, so it repeats none of it.
   * Absent in a list that mixes them, such as search results.
   */
  section?: RequestSectionKey;
  /** The asker's face; off in your own requests, which are all you. */
  showsFace?: boolean;
  /** Off where a few rows lead the page: one line each, and the card names the area. */
  showsArea?: boolean;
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
    section,
    showsArea = true,
  }: {
    linkedEmployeeId: string | null;
    /** It waits on the reader to answer or approve it. */
    needsYou: boolean;
    todayDate: string;
    absenceName?: string | null;
    /** Its row's date is when it was answered, so the line names its shift's day. */
    isPast?: boolean;
    section?: RequestSectionKey;
    showsArea?: boolean;
  },
): RowContent {
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const isSwap = request.type === "swap" && request.targetShiftDate != null;
  const target =
    linkedEmployeeId != null && request.targetEmpId === linkedEmployeeId
      ? "You"
      : request.targetName;
  // A call-off leads with its absence, the way people say it: "Sick call-off"
  // (owner, 2026-12-23).
  const calloffAbsence = request.type === "calloff" ? absenceName?.trim() || null : null;
  const kind = calloffAbsence ? `${calloffAbsence} call-off` : requestKindLabel(request);
  // Your requests leads with the kind, and every row of Open shifts is one.
  const detailKind = section === "yours" || section === "open-shifts" ? null : kind;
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
      section === "yours"
        ? describeOwnShiftRequest(request, linkedEmployeeId, absenceName)
        : target == null
          ? copy.title
          : request.type === "swap"
            ? copy.title
            : `${copy.title} \u2192 ${target}`,
    swapsWith: section !== "yours" && request.type === "swap" ? target : null,
    detail: isSwap
      ? line(
          detailKind,
          other.date === date
            ? `${shift} for ${otherShift}${day}`
            : `${shift}${day} for ${otherShift}, ${formatScheduleDateLabel(other.date, todayDate)}`,
        )
      : line(
          detailKind,
          `${shift}${day}`,
          showsArea && !isPast ? getPresentationFocusAreaName(first.presentation) : null,
        ),
    state:
      needsYou || section === "open-shifts"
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
  /** What the request asks for, or did, on its asker's face. */
  mark?: ShiftRequestMark | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { state, swapsWith } = content;
  const spokenTitle = swapsWith ? `${content.title} swaps with ${swapsWith}` : content.title;

  return (
    <PressableRow
      accessibilityLabel={[spokenTitle, outcomePill ? null : when, content.detail, state?.label]
        .filter(Boolean)
        .join(". ")}
      onPress={onPress}
      selected={selected}
      style={[styles.row, outcomePill && styles.rowTop, selected && styles.selected]}
    >
      {face ? (
        <PersonAvatar {...face} size={REQUEST_LIST_FACE_SIZE}>
          {mark ? (
            <RequestMarkBadge
              faceSize={REQUEST_LIST_FACE_SIZE}
              ground={selected ? mobileColors.selectedRowBg : mobileColors.background}
              mark={mark}
            />
          ) : null}
        </PersonAvatar>
      ) : null}
      <View style={styles.body}>
        <View style={[styles.titleLine, outcomePill && styles.titleLineTop]}>
          <Text style={styles.title}>
            {content.title}
            {swapsWith ? (
              <>
                {"\u00a0"}
                <InlineSwapMark
                  color={mobileColors.textMuted}
                  textStyle={mobileText.rowTitle}
                />{" "}
                {swapsWith}
              </>
            ) : null}
          </Text>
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
        section: row.section,
        showsArea: row.showsArea,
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
      mark={describeShiftRequestMark(request)}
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
        title: `${shift} · ${formatStaffNeeded(openShift.needed)}`,
        swapsWith: null,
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
