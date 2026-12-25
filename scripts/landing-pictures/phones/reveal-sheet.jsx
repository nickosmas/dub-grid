// The request card's sheet at rest, as iOS presents it: clear of the screen's
// edges, on its grabber, with its answers at the foot.
import { StyleSheet, View } from "react-native";

import { IOS_GRABBER_SPACE } from "../../../apps/mobile/src/shared/components/sheet-open-size";
import { InsideSheetContext } from "../../../apps/mobile/src/shared/layout/insideSheet";
import { useSheetColors } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../apps/mobile/src/shared/theme/tokens";

const HOME_INDICATOR = 26;

export function RevealSheet({ visible, header, footer }) {
  const colors = useSheetColors();
  if (!visible) return null;
  return (
    <InsideSheetContext.Provider value>
      <View style={{ backgroundColor: colors.background, borderRadius: 46, overflow: "hidden" }}>
        <View style={{ height: IOS_GRABBER_SPACE, alignItems: "center", paddingTop: 5 }}>
          <View
            style={{
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: colors.textSubtle,
              opacity: 0.5,
            }}
          />
        </View>
        <View style={{ paddingHorizontal: mobileSpace.xl }}>{header}</View>
        {footer ? (
          <View
            style={{
              borderTopColor: colors.borderSubtle,
              borderTopWidth: StyleSheet.hairlineWidth,
              paddingHorizontal: mobileSpace.xl,
              paddingTop: mobileSpace.md,
              paddingBottom: HOME_INDICATOR,
            }}
          >
            {footer}
          </View>
        ) : (
          <View style={{ height: HOME_INDICATOR + mobileSpace.xl }} />
        )}
      </View>
    </InsideSheetContext.Provider>
  );
}
