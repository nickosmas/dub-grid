import { Platform } from "react-native";

/** Inter's own line, in ems. */
const INTER_LINE = 1.21;

/**
 * How far below the text's baseline a view inside it already stands, before
 * the reader's text size. Android stands it on the baseline; iOS lower, by
 * half of what the line has over the font's own.
 */
export function inlineViewOffset({
  fontSize,
  lineHeight,
}: {
  fontSize: number;
  lineHeight: number;
}): number {
  return Platform.OS === "ios" ? (lineHeight - fontSize * INTER_LINE) / 2 : 0;
}
