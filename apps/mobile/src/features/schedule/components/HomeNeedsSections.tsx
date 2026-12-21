import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import type { MobileShiftRequest } from "@dubgrid/contracts";
import { Fragment, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AvatarStack, type AvatarStackPerson } from "../../../shared/components/AvatarStack";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { WashInk } from "../../../shared/layout/WashInk";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { OpenShiftRow, RequestRow } from "../../shift-requests/components/RequestRow";
import { createStyles as createRequestStyles } from "../../shift-requests/screens/requestsScreenStyles";
import type { HomeNeeds } from "../lib/home-day";
import { getInitials } from "./MyScheduleSections";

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
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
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
  titleColor,
}: {
  needs: HomeNeeds;
  /** Only on a day off or a week with none of your shifts. */
  openShiftsTitle: string | null;
  linkedEmployeeId: string | null;
  now: Date;
  timeZone: string | null | undefined;
  titleColor?: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const absenceTypes = useBootstrap(useAccessToken()).data?.absenceTypes;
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
  const requestRow = (request: MobileShiftRequest, needsYou = false) => (
    <RequestRow
      absenceName={
        absenceTypes?.find((type) => type.id === request.absenceTypeId)?.name?.trim() ?? null
      }
      linkedEmployeeId={linkedEmployeeId}
      needsYou={needsYou}
      now={now}
      request={request}
      timeZone={timeZone}
      onPress={() => openRequestPage(request.id)}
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
      {section(
        "Needs you",
        needs.needsYou.map((request) => requestRow(request, true)),
      )}
      {section(
        "Your requests",
        needs.yours.map((request) => requestRow(request)),
      )}
      {openShiftsTitle
        ? section(
            openShiftsTitle,
            needs.openShifts.map((item) =>
              item.kind === "open_shift" ? (
                <OpenShiftRow
                  now={now}
                  openShift={item.openShift}
                  timeZone={timeZone}
                  onPress={() => openRequestPage(item.openShift.id)}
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

const FACE_SIZE = 28;

/** Who else works: the first few faces, then how many more (owner, 2026-12-20). */
export function WhoIsWorkingRow({
  title,
  people,
  date,
}: {
  title: string;
  people: readonly WorkingPerson[];
  /** The day the Schedule tab opens on. */
  date: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const count = `${people.length} ${people.length === 1 ? "person" : "people"}`;
  return (
    <PressableRow
      accessibilityLabel={`${title}, ${count}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
      style={styles.whoRow}
    >
      <Text numberOfLines={2} style={styles.whoTitle}>
        {title}
      </Text>
      <AvatarStack
        ground={mobileColors.surface}
        people={workingStackPeople(people)}
        size={FACE_SIZE}
        total={people.length}
      />
      <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
    </PressableRow>
  );
}

/** Who's working, as a face stack draws them. */
export function workingStackPeople(people: readonly WorkingPerson[]): AvatarStackPerson[] {
  return people.map((person) => ({
    id: person.employeeId,
    initials: getInitials(person.employeeName),
    avatarColor: person.employeeAvatarColor,
  }));
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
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
      ...mobileElevation("card", isDark),
    },
    whoTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      flex: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
  });
