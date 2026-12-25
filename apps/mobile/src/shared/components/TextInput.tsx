import { forwardRef } from "react";
import { TextInput as NativeTextInput, type TextInputProps } from "react-native";
import { scaleTextStyle, useFontScale } from "./text-scale";

/**
 * react-native's `TextInput` under the same text-size limits as `Text`. A
 * single-line field never takes a `lineHeight`: iOS adds the extra height
 * above the letters, which pushes a "g" or "@" out of the field's text area
 * and cuts it off. The field centers its own line.
 */
export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function TextInput(
  { maxFontSizeMultiplier, multiline, style, ...props },
  ref,
) {
  const scaled = scaleTextStyle(style, useFontScale(), { requested: maxFontSizeMultiplier });
  return (
    <NativeTextInput
      ref={ref}
      {...props}
      allowFontScaling={false}
      multiline={multiline}
      style={[style, scaled, multiline ? null : { lineHeight: undefined }]}
    />
  );
});
