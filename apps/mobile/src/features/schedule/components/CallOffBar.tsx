import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import {
  callOffTicks,
  formatCallOffClock,
  formatCallOffHours,
  type CallOffStretch,
} from "@dubgrid/schedule-core";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileText, type MobileColors } from "../../../shared/theme/tokens";

const BAR_HEIGHT = 8;
const LABEL_WIDTH = 72;

type Piece = { gap: false; stretch: CallOffStretch } | { gap: true; start: number; end: number };

// The web's 135deg repeating gradient: 2px stripes every 5px, measured
// across the stripe. Drawn as explicit shapes because a rotated SVG pattern
// renders jagged on iOS.
const STRIPE_PERIOD = 5 * Math.SQRT2;
const STRIPE_WIDTH = 2 * Math.SQRT2;

function stripePath(width: number, height: number): string {
  const parts: string[] = [];
  for (let x = -height; x < width; x += STRIPE_PERIOD) {
    parts.push(
      `M${x} ${height}L${x + height} 0H${x + height + STRIPE_WIDTH}L${x + STRIPE_WIDTH} ${height}Z`,
    );
  }
  return parts.join("");
}

/** Fills its parent with the absence's stripes. */
export function CallOffStripes({ color, tint }: { color: string; tint: string }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      onLayout={(event) => {
        const width = Math.ceil(event.nativeEvent.layout.width);
        const height = Math.ceil(event.nativeEvent.layout.height);
        setSize((current) =>
          current.width === width && current.height === height ? current : { width, height },
        );
      }}
      style={[StyleSheet.absoluteFill, { backgroundColor: tint }]}
    >
      {size.width > 0 && size.height > 0 ? (
        <Svg height={size.height} width={size.width}>
          <Path d={stripePath(size.width, size.height)} fill={color} />
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * A partly called-off shift's scheduled time as one bar, the web's design:
 * worked solid, the absence striped. Stretches whose times touch join with no
 * gap and their shared time is named once, at the seam; a break stays open.
 */
export function CallOffBar({
  stretches,
  live = false,
}: {
  stretches: readonly CallOffStretch[];
  /** On duty: the worked stretch reads green, as the progress bar does. */
  live?: boolean;
}) {
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pieces: Piece[] = [];
  stretches.forEach((stretch, index) => {
    const previous = stretches[index - 1];
    if (previous && stretch.start > previous.end) {
      pieces.push({ gap: true, start: previous.end, end: stretch.start });
    }
    pieces.push({ gap: false, stretch });
  });
  const start = stretches[0].start;
  const span = stretches[stretches.length - 1].end - start;
  const percent = (minutes: number) => ((minutes - start) / span) * 100;
  const label = stretches
    .map(
      (stretch) =>
        `${stretch.name} ${formatCallOffClock(stretch.start)} to ${formatCallOffClock(stretch.end)}`,
    )
    .join(", ");

  return (
    <View accessibilityLabel={label} accessible style={styles.root} testID="call-off-bar">
      <View style={styles.row}>
        {pieces.map((piece, index) => {
          const flex = piece.gap
            ? piece.end - piece.start
            : piece.stretch.end - piece.stretch.start;
          if (piece.gap) return <View key={`gap-${piece.start}`} style={{ flex }} />;
          const last = index === pieces.length - 1 && pieces.length > 1;
          return (
            <Text
              key={`name-${piece.stretch.start}`}
              numberOfLines={1}
              style={[styles.name, { flex, textAlign: last ? "right" : "left" }]}
            >
              <Text style={piece.stretch.kind === "absent" ? styles.absentName : styles.workedName}>
                {piece.stretch.name}
              </Text>
              <Text style={styles.hours}>
                {` · ${formatCallOffHours(piece.stretch.end - piece.stretch.start)}`}
              </Text>
            </Text>
          );
        })}
      </View>
      <View style={styles.bar}>
        {pieces.map((piece, index) => {
          if (piece.gap) {
            return (
              <View
                key={`gap-bar-${piece.start}`}
                style={[styles.gap, { flex: piece.end - piece.start }]}
              />
            );
          }
          const opens = index === 0 || pieces[index - 1].gap;
          const closes = index === pieces.length - 1 || pieces[index + 1].gap;
          const shape = {
            borderBottomLeftRadius: opens ? 4 : 0,
            borderBottomRightRadius: closes ? 4 : 0,
            borderTopLeftRadius: opens ? 4 : 0,
            borderTopRightRadius: closes ? 4 : 0,
            flex: piece.stretch.end - piece.stretch.start,
          };
          return piece.stretch.kind === "absent" ? (
            <View key={`bar-${piece.stretch.start}`} style={[styles.piece, shape]}>
              <CallOffStripes color={colors.danger} tint={colors.dangerBorder} />
            </View>
          ) : (
            <View
              key={`bar-${piece.stretch.start}`}
              style={[
                styles.piece,
                shape,
                { backgroundColor: live ? colors.success : colors.textSubtle },
              ]}
            />
          );
        })}
      </View>
      <View style={styles.ticks}>
        {callOffTicks(stretches).map((tick) => {
          const at = percent(tick.at);
          const place =
            tick.align === "start"
              ? { left: `${at}%` as const }
              : tick.align === "end"
                ? { right: `${100 - at}%` as const }
                : { left: `${at}%` as const, marginLeft: -LABEL_WIDTH / 2, width: LABEL_WIDTH };
          return (
            <Text
              key={`${tick.at}-${tick.align}`}
              numberOfLines={1}
              style={[
                styles.tick,
                tick.align === "seam" && styles.seam,
                {
                  textAlign:
                    tick.align === "end" ? "right" : tick.align === "seam" ? "center" : "left",
                },
                place,
              ]}
            >
              {formatCallOffClock(tick.at)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(colors: MobileColors) {
  return StyleSheet.create({
    absentName: { ...mobileText.label, color: colors.dangerText },
    bar: { flexDirection: "row", height: BAR_HEIGHT },
    gap: {
      alignSelf: "center",
      borderColor: colors.border,
      borderStyle: "dashed",
      borderTopWidth: 1.5,
      marginHorizontal: 4,
    },
    hours: { color: colors.textMuted },
    name: { ...mobileText.caption },
    piece: { height: BAR_HEIGHT, overflow: "hidden" },
    root: { gap: 4 },
    row: { flexDirection: "row" },
    seam: { ...mobileText.label, color: colors.textPrimary },
    tick: { ...mobileText.caption, color: colors.textMuted, position: "absolute", top: 0 },
    ticks: { height: 16 },
    workedName: { ...mobileText.label, color: colors.textSecondary },
  });
}
