import { forwardRef, useMemo, useState } from "react";
import {
  StyleSheet,
  View,
  type TextInput as NativeTextInput,
  type TextInputProps,
} from "react-native";
import { Text } from "../../../shared/components/Text";
import { TextInput } from "../../../shared/components/TextInput";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileInputText,
  mobileRadii,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";

export const CODE_LENGTH = 6;

/**
 * Digits only, at most six. A paste or a message's whole text ("Your DubGrid
 * code is 482 915") still yields the code, which is why the input carries no
 * `maxLength`: it would cut the text before the digits are picked out.
 */
export function readCode(text: string): string {
  return text.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

type CodeBoxesProps = Pick<
  TextInputProps,
  "accessibilityLabel" | "autoFocus" | "inputAccessoryViewID"
> & {
  value: string;
  hasError?: boolean;
  onChangeCode: (code: string) => void;
};

/**
 * A one-time code as six boxes on the auth field's style. One transparent
 * input lies over the boxes and owns the keyboard, focus, paste and autofill
 * (`one-time-code` is iOS `oneTimeCode` and Android `sms-otp`), so the code
 * from Messages or a password manager lands whole; the boxes only draw it.
 */
export const CodeBoxes = forwardRef<NativeTextInput, CodeBoxesProps>(function CodeBoxes(
  { value, hasError = false, onChangeCode, accessibilityLabel, autoFocus, inputAccessoryViewID },
  ref,
) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [focused, setFocused] = useState(false);
  const activeIndex = focused && value.length < CODE_LENGTH ? value.length : -1;

  return (
    <View style={styles.row}>
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          key={index}
          style={[
            styles.box,
            IS_NATIVE_LIST && styles.boxNative,
            index === activeIndex && styles.boxActive,
            hasError && styles.boxError,
          ]}
        >
          {index === activeIndex ? (
            <View style={styles.caret} />
          ) : (
            <Text fit="fixed" style={styles.digit}>
              {value[index] ?? ""}
            </Text>
          )}
        </View>
      ))}
      <TextInput
        accessibilityLabel={accessibilityLabel}
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        caretHidden
        inputAccessoryViewID={inputAccessoryViewID}
        inputMode="numeric"
        keyboardType="number-pad"
        ref={ref}
        // Typing always lands at the end: a tap on the first box must not
        // put the cursor in front of digits already entered.
        selection={{ start: value.length, end: value.length }}
        selectionColor="transparent"
        style={styles.input}
        value={value}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => onChangeCode(readCode(text))}
        onFocus={() => setFocused(true)}
      />
    </View>
  );
});

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      gap: 8,
    },
    box: {
      flex: 1,
      height: 60,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: mobileRadii.control,
      borderWidth: 1.5,
      borderColor: mobileColors.inputBorder,
      backgroundColor: mobileColors.surface,
    },
    // The phones draw the boxes by their fill, so the box being typed into is
    // the only one with a strong outline.
    boxNative: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: mobileColors.inputEdgeOnHalo,
      backgroundColor: mobileColors.inputBackgroundOnHalo,
    },
    boxActive: {
      borderWidth: 1.5,
      borderColor: mobileColors.inputBorderFocused,
    },
    boxError: {
      borderWidth: 1.5,
      borderColor: mobileColors.inputBorderError,
    },
    caret: {
      width: 2,
      height: mobileText.display.fontSize,
      borderRadius: 1,
      backgroundColor: mobileColors.brand,
    },
    digit: {
      ...mobileInputText("semibold"),
      fontSize: mobileText.display.fontSize,
      lineHeight: mobileText.display.lineHeight,
      color: mobileColors.textPrimary,
    },
    input: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      ...mobileInputText("regular"),
      color: "transparent",
      backgroundColor: "transparent",
    },
  });
