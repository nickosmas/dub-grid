import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "../../../shared/components/AppText";
import { Screen } from "../../../shared/components/Screen";
import { PaneBarTitle } from "../../../shared/layout/paneHeader";
import { PageBarTitle } from "../../../shared/navigation/PageBarTitle";
import { usePageTitlePassed } from "../../../shared/navigation/usePageTitlePassed";
import { mobileSpace } from "../../../shared/theme/tokens";
import { SettingsArt, type SettingsArtName } from "./SettingsArt";

const CAPTION_MAX_WIDTH = 320;

type ScreenProps = ComponentProps<typeof Screen>;

/**
 * A page Profile opens (owner, 2026-12-27): its drawing, its name and what it
 * is for, centered over its cards. The bar holds only Back until the name has
 * scrolled away. The top draws at once, so only the cards wait for data.
 */
export function SettingsPage({
  art,
  title,
  caption,
  embedded = false,
  children,
  ...screen
}: {
  art: SettingsArtName;
  title: string;
  caption: string;
  /** Beside Profile on an open iPhone Duo, where the list already names it. */
  embedded?: boolean;
  children: ReactNode;
} & Pick<ScreenProps, "footer" | "onRefresh" | "refreshing" | "scrollEnabled">) {
  const { passed, onScroll, onTitleLayout } = usePageTitlePassed();
  return (
    <Screen {...screen} bottomPaddingMode="tabbed" onScroll={onScroll} scrollEventThrottle={16}>
      {embedded ? (
        <PaneBarTitle large={false} title="" />
      ) : (
        <PageBarTitle title={title} visible={passed} />
      )}
      <View style={styles.top}>
        <View onLayout={onTitleLayout} style={styles.heading}>
          <SettingsArt name={art} />
          <AppText accessibilityRole="header" align="center" variant="display">
            {title}
          </AppText>
        </View>
        <AppText align="center" style={styles.caption} tone="secondary" variant="body">
          {caption}
        </AppText>
      </View>
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    alignItems: "center",
    gap: mobileSpace.sm,
    paddingHorizontal: mobileSpace.md,
    paddingTop: mobileSpace.xs,
  },
  heading: {
    alignItems: "center",
    alignSelf: "stretch",
    gap: mobileSpace.lg,
  },
  caption: {
    maxWidth: CAPTION_MAX_WIDTH,
  },
});
