import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import {
  capitalizeFirst,
  describePastPeopleRequest,
  describePeopleRequestAsk,
  describePeopleRequestDay,
  PEOPLE_REQUEST_OUTCOMES,
} from "@dubgrid/domain";
import { Fragment, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "../../../shared/components/AppIcon";
import { Chip } from "../../../shared/components/Chip";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { PressableRow } from "../../../shared/components/PressableRow";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { Text } from "../../../shared/components/Text";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileElevation,
  mobileListRow,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import type { RequesterFace } from "../lib/requesterFace";

const FACE_SIZE = 36;
/** The card leads the page; the rest are behind its heading. */
const CARD_ROWS = 3;

type ListProps = {
  requests: readonly MobileProfileChangeRequest[];
  faceOf: (request: MobileProfileChangeRequest) => RequesterFace;
  viewerUserId: string | null;
  timeZone: string | null;
  onOpen: (request: MobileProfileChangeRequest) => void;
};

/** One account request: who asked and for what, with its day or how it ended. */
function PeopleRequestRow({
  request,
  face,
  isOwn,
  timeZone,
  inset,
  selected = false,
  onPress,
}: {
  request: MobileProfileChangeRequest;
  face: RequesterFace;
  isOwn: boolean;
  timeZone: string | null;
  inset: number;
  selected?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors, false), [mobileColors]);
  const waiting = request.status === "pending";
  const name = isOwn ? "You" : request.requesterName;
  const detail = waiting ? describePeopleRequestAsk(request) : describePastPeopleRequest(request);
  const end = waiting
    ? capitalizeFirst(describePeopleRequestDay(request.createdAt, timeZone))
    : PEOPLE_REQUEST_OUTCOMES[request.status];
  return (
    <PressableRow
      accessibilityLabel={`${name}. ${detail}. ${end}`}
      selected={selected}
      style={[
        styles.row,
        { paddingHorizontal: inset },
        selected &&
          splitSelectedRowStyle(mobileColors, { horizontal: inset, vertical: mobileSpace.md }),
      ]}
      onPress={onPress}
    >
      <PersonAvatar {...face} name={request.requesterName} size={FACE_SIZE} />
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text style={styles.name}>{name}</Text>
          {waiting ? (
            <Text style={styles.when}>{end}</Text>
          ) : (
            <Chip label={end} tone={request.status === "approved" ? "success" : "neutral"} />
          )}
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </PressableRow>
  );
}

function Rows({
  requests,
  faceOf,
  viewerUserId,
  timeZone,
  onOpen,
  inset,
  selectedId,
}: ListProps & { inset: number; selectedId?: string | null }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors, false), [mobileColors]);
  return requests.map((request, index) => (
    <Fragment key={request.id}>
      {index > 0 ? (
        <View style={[styles.divider, { marginLeft: inset + FACE_SIZE + mobileSpace.md }]} />
      ) : null}
      <PeopleRequestRow
        face={faceOf(request)}
        inset={inset}
        isOwn={viewerUserId !== null && request.requesterUserId === viewerUserId}
        request={request}
        selected={selectedId === request.id}
        timeZone={timeZone}
        onPress={() => onOpen(request)}
      />
    </Fragment>
  ));
}

/** Account requests straight on the page, edge to edge. */
export function PeopleRequestList(props: ListProps & { selectedId?: string | null }) {
  return (
    <View style={{ marginHorizontal: -getScreenGutter() }}>
      <Rows {...props} inset={getScreenGutter()} />
    </View>
  );
}

/** What waits, at the top of People: the longest waiting, and the way to all of them. */
export function PeopleRequestsCard({ onOpenAll, ...props }: ListProps & { onOpenAll: () => void }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const count = props.requests.length.toLocaleString("en-US");
  return (
    <View style={styles.card} testID="people-requests-card">
      <PressableRow
        accessibilityLabel={`Account requests, ${count}`}
        style={styles.heading}
        onPress={onOpenAll}
      >
        <Text style={styles.headingTitle}>Account requests</Text>
        <Text style={styles.headingCount}>{count}</Text>
        <View style={styles.spacer} />
        <AppIcon color={mobileColors.textSubtle} name="forward" size={22} />
      </PressableRow>
      <Rows {...props} inset={mobileSpace.lg} requests={props.requests.slice(0, CARD_ROWS)} />
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      paddingVertical: mobileSpace.xs,
      borderRadius: mobileRadii.card,
      backgroundColor: mobileColors.surface,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.borderSubtle,
      ...mobileElevation("card", isDark),
    },
    heading: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      minHeight: mobileListRow.minHeight,
      paddingHorizontal: mobileSpace.lg,
    },
    headingTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    headingCount: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    spacer: {
      flex: 1,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingVertical: mobileSpace.md,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.border,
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
    name: {
      ...mobileText.rowTitle,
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
  });
