import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getScreenGutter, hasSideColumn } from "../../../../shared/components/screen-layout";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileSpacing, type MobileColors } from "../../../../shared/theme/tokens";
import { HomeGlassHeader } from "../../../dashboard/components/HomeGlassHeader";
import { MeHeroCard, UpcomingShiftsSection } from "../../../schedule/components/MyScheduleSections";
import { DuoHomePreview } from "./DuoHomePreview";
import { PhoneFrame } from "./PreviewFrames";
import { usePreviewHome } from "./preview-home";
import { PREVIEW_TIME } from "./sample-data";

const noop = () => undefined;

/**
 * Home in a frame of the device the tour runs on: an iPhone or an Android
 * phone, or on an iPhone Duo the Duo itself, open or closed as it is held.
 */
export function HomePhonePreview() {
  const split = useSplitLayout();
  const insets = useSafeAreaInsets();
  if (split) return <DuoHomePreview open />;
  if (hasSideColumn(insets)) return <DuoHomePreview open={false} />;
  return <PhoneHomePreview />;
}

function PhoneHomePreview() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { sample, greeting } = usePreviewHome();
  const gutter = getScreenGutter();

  return (
    <PhoneFrame wash>
      <View style={{ paddingHorizontal: gutter }}>
        <View style={styles.homeHeader}>
          <HomeGlassHeader
            firstName={greeting.firstName}
            greeting={greeting.greeting}
            hours={sample.week.hours}
            ownsStatusBar={false}
            range={sample.week.range}
            shiftCount={sample.week.entries.length}
            todayDate={sample.today}
            unreadCount={0}
            onNextWeek={noop}
            onPreviousWeek={noop}
            onToday={noop}
          />
        </View>
        <View style={styles.mePage}>
          <MeHeroCard
            currentDate={sample.today}
            currentTime={PREVIEW_TIME}
            featuredItem={sample.week.featuredItem}
            hasWeekItems
            shiftmates={sample.shiftmates}
            status="active"
            surface
            timing={sample.timing}
            weekDays={sample.week.weekDays}
          />
          <UpcomingShiftsSection
            items={sample.week.items}
            onPressEntry={noop}
            todayDate={sample.today}
            weekDays={sample.week.weekDays}
          />
        </View>
      </View>
    </PhoneFrame>
  );
}

const createStyles = (_mobileColors: MobileColors) =>
  StyleSheet.create({
    homeHeader: {
      marginBottom: mobileSpacing.sectionGap,
    },
    mePage: {
      gap: mobileSpace["2xl"],
      paddingTop: mobileSpace.sm,
    },
  });
