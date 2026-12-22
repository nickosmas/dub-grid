import Ionicons from "@expo/vector-icons/Ionicons";
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { StyleSheet, View } from "react-native";
import { TextInput } from "../components/TextInput";
import { NativeSearchField, type NativeSearchFieldRef } from "../../../modules/search-field";
import type { SearchFieldHandle } from "../components/ScreenSearch";
import { useMobileColors } from "../providers/ThemeModeProvider";
import {
  mobileInputText,
  mobileRadii,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../theme/tokens";

/** UIKit's search field height. */
const NATIVE_SEARCH_HEIGHT = 36;

/**
 * A list pane's search in a split view, above the list: the navigation bar's
 * search would span both panes. On iOS it is UIKit's own search field; where
 * that isn't built in, a field drawn to match.
 */
export function PaneSearch({
  placeholder,
  onChange,
  onFocusChange,
  ref,
}: {
  placeholder: string;
  onChange: (text: string) => void;
  onFocusChange?: (focused: boolean) => void;
  ref?: Ref<SearchFieldHandle>;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const native = useRef<NativeSearchFieldRef>(null);
  const [drawnText, setDrawnText] = useState("");
  const changeDrawn = (text: string) => {
    setDrawnText(text);
    onChange(text);
  };
  useImperativeHandle(
    ref,
    () => ({
      fill: (text) => {
        void native.current?.setText?.(text);
        setDrawnText(text);
        onChange(text);
      },
    }),
    [onChange],
  );

  if (NativeSearchField) {
    return (
      <NativeSearchField
        ref={native}
        accessibilityLabel={placeholder}
        onChangeText={(event) => onChange(event.nativeEvent.text)}
        onFocusChange={(event) => onFocusChange?.(event.nativeEvent.focused)}
        placeholder={placeholder}
        style={styles.native}
      />
    );
  }

  return (
    <View style={styles.drawn}>
      <Ionicons color={mobileColors.textSubtle} name="search" size={18} />
      <TextInput
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        onBlur={() => onFocusChange?.(false)}
        onChangeText={changeDrawn}
        onFocus={() => onFocusChange?.(true)}
        placeholder={placeholder}
        placeholderTextColor={mobileColors.textSubtle}
        returnKeyType="search"
        style={[styles.input, mobileInputText()]}
        value={drawnText}
      />
    </View>
  );
}

function createStyles(mobileColors: MobileColors) {
  return StyleSheet.create({
    native: {
      height: NATIVE_SEARCH_HEIGHT,
    },
    drawn: {
      alignItems: "center",
      backgroundColor: mobileColors.surfaceMuted,
      borderRadius: mobileRadii.control,
      flexDirection: "row",
      gap: mobileSpace.sm,
      minHeight: 40,
      paddingHorizontal: mobileSpace.md,
    },
    input: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
      flex: 1,
      paddingVertical: mobileSpace.sm,
    },
  });
}
