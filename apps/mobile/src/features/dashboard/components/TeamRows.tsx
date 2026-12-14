import { useMemo, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import type { MobileDashboardResponse, MobileShiftRequest } from "@dubgrid/contracts";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileListRow,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  describeRequestMeta,
  describeRequestTitle,
  describeShortShift,
  describeShortShiftMeta,
  relativeDayWord,
} from "../lib/team-week";

type OpenShift = MobileDashboardResponse["openShifts"][number];
type IconName = ComponentProps<typeof Ionicons>["name"];

const TILE = 44;

/**
 * A Team row: a 44pt tile that says what the row is (a request's kind, or a
 * day), a bold title with its line under it, then whatever sits at the end.
 * Rows that open something end in a chevron.
 */
function TileRow({
  tile,
  title,
  meta,
  end,
  accessibilityLabel,
  onPress,
}: {
  tile: ReactNode;
  title: string;
  meta: ReactNode;
  end?: ReactNode;
  accessibilityLabel: string;
  onPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const body = (
    <>
      {tile}
      <View style={styles.copy}>
        <Text numberOfLines={2} style={styles.title}>
          {title}
        </Text>
        <Text style={styles.meta}>{meta}</Text>
      </View>
      {end}
      {onPress ? (
        <Ionicons color={mobileColors.textMuted} name="chevron-forward" size={16} />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View accessibilityLabel={accessibilityLabel} accessible style={styles.row}>
        {body}
      </View>
    );
  }
  return (
    <PressableRow accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.row}>
      {body}
    </PressableRow>
  );
}

function IconTile({ name, ink, fill }: { name: IconName; ink: string; fill: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View style={[styles.tile, { backgroundColor: fill }]}>
      <Ionicons color={ink} name={name} size={20} />
    </View>
  );
}

/** The way each request moves a shift, in the colors its result banner uses. */
function requestLook(
  type: MobileShiftRequest["type"],
  colors: MobileColors,
): { name: IconName; ink: string; fill: string } {
  if (type === "swap") {
    return { name: "swap-horizontal", ink: colors.warningText, fill: colors.warningSoft };
  }
  if (type === "calloff") {
    return { name: "remove", ink: colors.dangerText, fill: colors.dangerSoft };
  }
  return { name: "arrow-down", ink: colors.successText, fill: colors.successSoft };
}

/** A request waiting on the manager; it opens the request, where it is answered. */
export function NeedsRequestRow({ request }: { request: MobileShiftRequest }) {
  const mobileColors = useMobileColors();
  const title = describeRequestTitle(request);
  const meta = describeRequestMeta(request);
  return (
    <TileRow
      accessibilityLabel={`${title}, ${meta}`}
      meta={meta}
      tile={<IconTile {...requestLook(request.type, mobileColors)} />}
      title={title}
      onPress={() => router.push({ pathname: "/(tabs)/requests/[id]", params: { id: request.id } })}
    />
  );
}

/** "6 changes not published": published from the web, so the row opens nothing. */
export function NeedsUnpublishedRow({ label }: { label: string }) {
  const mobileColors = useMobileColors();
  return (
    <TileRow
      accessibilityLabel={`${label}. Publish them from DubGrid on the web.`}
      meta="Publish them from DubGrid on the web"
      tile={
        <IconTile
          fill={mobileColors.surfaceMuted}
          ink={mobileColors.textMuted}
          name="create-outline"
        />
      }
      title={label}
    />
  );
}

/** One short shift: its day as a tile, the shift, its times and area, and how many it needs. */
export function ShortShiftRow({
  shift,
  todayDate,
  onPress,
}: {
  shift: OpenShift;
  todayDate: string;
  onPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [year, month, day] = shift.date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
  const title = describeShortShift(shift);
  const meta = describeShortShiftMeta(shift);
  const when = relativeDayWord(shift.date, todayDate);
  return (
    <TileRow
      accessibilityLabel={`${weekday} ${day}, ${title}, ${meta}, ${shift.needed} needed`}
      end={
        <View style={styles.figure}>
          <Text style={styles.needed}>{shift.needed}</Text>
          <Text style={styles.neededLabel}>needed</Text>
        </View>
      }
      meta={
        when ? (
          <>
            <Text style={styles.metaStrong}>{when}</Text>
            {meta ? ` · ${meta}` : ""}
          </>
        ) : (
          meta
        )
      }
      tile={
        <View style={[styles.tile, styles.dayTile]}>
          <Text fit="compact" style={styles.tileWeekday}>
            {weekday}
          </Text>
          <Text fit="compact" style={styles.tileDay}>
            {day}
          </Text>
        </View>
      }
      title={title}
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
      paddingVertical: mobileListRow.paddingVertical,
    },
    tile: {
      width: TILE,
      height: TILE,
      borderRadius: mobileRadii.control,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    dayTile: {
      backgroundColor: mobileColors.surfaceMuted,
    },
    tileWeekday: {
      ...mobileTextWeighted("micro", "semibold"),
      color: mobileColors.textMuted,
    },
    tileDay: {
      ...mobileText.bodyStrong,
      color: mobileColors.textPrimary,
    },
    copy: {
      flex: 1,
      minWidth: 0,
      gap: mobileListRow.titleGap,
    },
    title: {
      ...mobileText.bodyStrong,
      color: mobileColors.textPrimary,
    },
    meta: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    metaStrong: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textPrimary,
    },
    figure: {
      alignItems: "flex-end",
      flexShrink: 0,
    },
    needed: {
      ...mobileText.bodyStrong,
      color: mobileColors.dangerText,
    },
    neededLabel: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
  });
