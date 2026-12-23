import { createContext, useContext } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { mobileSpace } from "../../../../shared/theme/tokens";
import type { PreviewDeviceKind } from "../../lib/preview-device";

/** The status bar's ink: white over Home's wash, the page's own text color elsewhere. */
export const StatusInkContext = createContext("#FFFFFF");

/** An iPhone's signal: four rising bars. */
function IphoneSignal() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={12} viewBox="0 0 18 12" width={18}>
      {[4, 6.5, 9, 11.5].map((height, index) => (
        <Rect
          fill={INK}
          height={height}
          key={height}
          rx={1}
          width={3}
          x={index * 5}
          y={12 - height}
        />
      ))}
    </Svg>
  );
}

/** An iPhone's wifi: a dot under two arcs, fanning upward. */
function IphoneWifi() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={12} viewBox="0 0 16 12" width={16}>
      <Path
        d="M1.3 4.4 A9.5 9.5 0 0 1 14.7 4.4"
        fill="none"
        stroke={INK}
        strokeLinecap="round"
        strokeWidth={2.1}
      />
      <Path
        d="M3.8 6.9 A6 6 0 0 1 12.2 6.9"
        fill="none"
        stroke={INK}
        strokeLinecap="round"
        strokeWidth={2.1}
      />
      <Path d="M8 11.4 L5.9 9.3 A3 3 0 0 1 10.1 9.3 Z" fill={INK} strokeLinejoin="round" />
    </Svg>
  );
}

/** An iPhone's battery: a faint outline, a full charge inside it and the cap. */
function IphoneBattery() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={13} viewBox="0 0 27 13" width={27}>
      <Rect
        fill="none"
        height={12}
        opacity={0.4}
        rx={3.6}
        stroke={INK}
        strokeWidth={1}
        width={23}
        x={0.5}
        y={0.5}
      />
      <Rect fill={INK} height={9} rx={2.2} width={20} x={2} y={2} />
      <Path d="M24.8 4.4 C26 4.8 26 8.2 24.8 8.6 Z" fill={INK} opacity={0.45} />
    </Svg>
  );
}

/** Android's wifi: a filled wedge, wide at the top. */
function AndroidWifi() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={13} viewBox="0 0 16 13" width={16}>
      <Path d="M8 12.6 L0.6 4.9 A10.6 10.6 0 0 1 15.4 4.9 Z" fill={INK} strokeLinejoin="round" />
    </Svg>
  );
}

/** Android's signal: a filled triangle rising to the right. */
function AndroidSignal() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={13} viewBox="0 0 14 14" width={13}>
      <Path
        d="M13 1 L13 13 L1 13 Z"
        fill={INK}
        stroke={INK}
        strokeLinejoin="round"
        strokeWidth={1.4}
      />
    </Svg>
  );
}

/** Android's battery: an upright, solid pill with its cap on top. */
function AndroidBattery() {
  const INK = useContext(StatusInkContext);
  return (
    <Svg height={15} viewBox="0 0 9 16" width={8.5}>
      <Rect fill={INK} height={2} rx={0.6} width={3.4} x={2.8} y={0.4} />
      <Rect fill={INK} height={13.4} rx={1.8} width={8} x={0.5} y={2.1} />
    </Svg>
  );
}

/** The right side of a phone's status bar, as that phone draws it. */
export function PreviewStatusIcons({ kind }: { kind: PreviewDeviceKind }) {
  return kind === "android" ? (
    <View style={styles.row} testID="preview-status-icons-android">
      <AndroidWifi />
      <AndroidSignal />
      <AndroidBattery />
    </View>
  ) : (
    <View style={styles.row} testID="preview-status-icons-iphone">
      <IphoneSignal />
      <IphoneWifi />
      <IphoneBattery />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.xs,
  },
});
