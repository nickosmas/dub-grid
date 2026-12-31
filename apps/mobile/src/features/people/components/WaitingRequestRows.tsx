import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import { describePeopleRequestAsk, describePeopleRequestDay } from "@dubgrid/domain";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "../../../shared/components/AppIcon";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileListRow,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { ProfileList } from "../../profile/components/ProfilePrimitives";

/** What this person is waiting on the viewer for, on their own page. */
export function WaitingRequestRows({
  requests,
  timeZone,
  onOpen,
}: {
  requests: readonly MobileProfileChangeRequest[];
  timeZone: string | null;
  onOpen: (request: MobileProfileChangeRequest) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <ProfileList>
      {requests.map((request) => {
        const ask = describePeopleRequestAsk(request);
        const asked = `Asked ${describePeopleRequestDay(request.createdAt, timeZone)}`;
        return (
          <PressableRow
            key={request.id}
            accessibilityLabel={`Waiting for your answer: ${ask}. ${asked}`}
            style={styles.row}
            onPress={() => onOpen(request)}
          >
            <View style={styles.icon}>
              <AppIcon color={mobileColors.warning} filled name="time" size={24} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>{ask}</Text>
              <Text style={styles.asked}>{asked}</Text>
            </View>
          </PressableRow>
        );
      })}
    </ProfileList>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      minHeight: mobileListRow.minHeight,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    // As wide as the icons of the rows under it, so their words line up.
    icon: {
      width: 28,
      alignItems: "center",
    },
    copy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    title: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    asked: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
  });
