import { forwardRef } from "react";
import { TextInput as NativeTextInput, type TextInputProps } from "react-native";
import { scaleTextStyle, useFontScale } from "./text-scale";

/** react-native's `TextInput` under the same text-size limits as `Text`. */
export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function TextInput(
  { maxFontSizeMultiplier, style, ...props },
  ref,
) {
  const scaled = scaleTextStyle(style, useFontScale(), { requested: maxFontSizeMultiplier });
  return <NativeTextInput ref={ref} {...props} allowFontScaling={false} style={[style, scaled]} />;
});
