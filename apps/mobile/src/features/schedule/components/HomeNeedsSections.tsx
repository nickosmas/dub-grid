import { getAvatarTone } from "@dubgrid/design-tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Fragment, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { WashInk } from "../../../shared/layout/WashInk";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { OpenShiftCard, RequestCard } from "../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestStyles } from "../../shift-requests/screens/requestsScreenStyles";
import type { HomeNeeds } from "../lib/home-day";
import { getInitials } from "./MyScheduleSections";

const NO_ACTION = () => undefined;

function openRequestPage(id: string) {
  router.push({ pathname: "/(tabs)/requests/[id]", params: { id } });
}

/** A heading in Home's pane: white while it sits over the blue at the top of the wash. */
export function HomePaneSectionTitle({
  children,
  color,
}: {
  children: string;
  /** Where it sits on a picture rather than the page. */
  color?: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <WashInk initial="light">
      {(tone) => (
        <Text
          accessibilityRole="header"
          style={[
            styles.sectionTitle,
            tone === "blue" && styles.sectionTitleOnBlue,
            color ? { color } : null,
          ]}
        >
          {children}
        </Text>
      )}
    </WashInk>
  );
}

/**
 * What needs you, your own requests and the shifts you could take, for the
 * day or week beside Home's list on an open iPhone Duo. Each is a row of the
 * Requests tab's own list and opens the request's page, where its answers are.
 */
export function HomeNeedsSections({
  needs,
  openShiftsTitle,
  linkedEmployeeId,
  now,
  timeZone,
  todayDate,
  titleColor,
}: {
  needs: HomeNeeds;
  /** Only on a day off or a week with none of your shifts. */
  openShiftsTitle: string | null;
  linkedEmployeeId: string | null;
  now: Date;
  timeZone: string | null | undefined;
  todayDate: string;
  titleColor?: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const rows = useMemo(() => createRequestStyles(mobileColors, isDark), [mobileColors, isDark]);

  const group = (items: ReactNode[]) => (
    <View style={rows.rowGroup}>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={rows.rowDivider} /> : null}
          {item}
        </Fragment>
      ))}
    </View>
  );
  const requestRow = (request: HomeNeeds["needsYou"][number]) => (
    <RequestCard
      canApprove={false}
      highlighted={false}
      linkedEmployeeId={linkedEmployeeId}
      now={now}
      pendingAction={null}
      request={request}
      timeZone={timeZone}
      variant="row"
      onAction={NO_ACTION}
      onSelect={() => openRequestPage(request.id)}
    />
  );
  const section = (title: string, items: ReactNode[]) =>
    items.length > 0 ? (
      <View key={title} style={styles.section}>
        <HomePaneSectionTitle color={titleColor}>{title}</HomePaneSectionTitle>
        {group(items)}
      </View>
    ) : null;

  return (
    <>
      {section("Needs you", needs.needsYou.map(requestRow))}
      {section("Your requests", needs.yours.map(requestRow))}
      {openShiftsTitle
        ? section(
            openShiftsTitle,
            needs.openShifts.map((item) =>
              item.kind === "open_shift" ? (
                <OpenShiftCard
                  linkedEmployeeId={linkedEmployeeId}
                  openShift={item.openShift}
                  pendingAction={null}
                  todayDate={todayDate}
                  variant="row"
                  onAction={NO_ACTION}
                  onSelect={() => openRequestPage(item.openShift.id)}
                />
              ) : (
                requestRow(item.request)
              ),
            ),
          )
        : null}
    </>
  );
}

/** Opens the Schedule tab on the day or week, rather than listing the team here. */
type WorkingPerson = {
  employeeId: string;
  employeeName: string;
  employeeAvatarColor?: number | null;
};

const STACK_FACES = 3;
const FACE_SIZE = 32;

/** Who else works: the first few faces, overlapped, with how many in all. */
export function WhoIsWorkingRow({
  title,
  people,
  date,
  inline = false,
}: {
  title: string;
  people: readonly WorkingPerson[];
  /** The day the Schedule tab opens on. */
  date: string;
  /** A line inside another card, under a hairline, rather than a card of its own. */
  inline?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const count = `${people.length} ${people.length === 1 ? "person" : "people"}`;
  return (
    <PressableRow
      accessibilityLabel={`${title}, ${count}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
      style={[styles.whoRow, inline && styles.whoRowInline]}
    >
      <View style={styles.whoCopy}>
        <Text numberOfLines={1} style={styles.whoTitle}>
          {title}
        </Text>
        <Text numberOfLines={1} style={styles.whoDetail}>
          {count}
        </Text>
      </View>
      <View style={styles.faces}>
        {people.slice(0, STACK_FACES).map((person, index) => {
          const tone = getAvatarTone(person.employeeId, isDark, person.employeeAvatarColor);
          return (
            <View
              key={person.employeeId}
              style={[
                styles.face,
                index > 0 && styles.faceOverlap,
                { backgroundColor: tone.backgroundColor, zIndex: STACK_FACES - index },
              ]}
            >
              <Text fit="fixed" style={[styles.faceText, { color: tone.textColor }]}>
                {getInitials(person.employeeName)}
              </Text>
            </View>
          );
        })}
      </View>
      <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.sm,
    },
    sectionTitle: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      paddingHorizontal: mobileSpace.sm,
      color: mobileColors.textPrimary,
    },
    sectionTitleOnBlue: {
      color: mobileHomeGlass.text,
    },
    whoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      backgroundColor: mobileColors.surface,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    whoRowInline: {
      backgroundColor: "transparent",
      borderRadius: 0,
      paddingHorizontal: 0,
      paddingVertical: mobileSpace.sm,
      marginTop: mobileSpace.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    whoCopy: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    whoTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    faces: {
      flexDirection: "row",
      alignItems: "center",
    },
    face: {
      width: FACE_SIZE,
      height: FACE_SIZE,
      borderRadius: FACE_SIZE / 2,
      borderWidth: 2,
      borderColor: mobileColors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    faceOverlap: {
      marginLeft: -FACE_SIZE / 3,
    },
    faceText: {
      ...mobileTextWeighted("caption", "semibold"),
    },
    whoDetail: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
