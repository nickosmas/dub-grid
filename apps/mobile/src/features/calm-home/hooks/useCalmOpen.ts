import { useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

/**
 * Whether the calm Home shows your next shift and week under its sentence.
 * Closing it, with its button, the Home tab or Android's Back, returns to
 * this week.
 */
export function useCalmOpen(goToThisWeek: () => void) {
  const navigation = useNavigation();
  const [isOpen, setOpen] = useState(false);
  const goToThisWeekRef = useRef(goToThisWeek);
  goToThisWeekRef.current = goToThisWeek;

  const onOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) goToThisWeekRef.current();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const close = () => {
      if (navigation.isFocused()) onOpenChange(false);
    };
    const tab = navigation.getParent() ?? navigation;
    const stopTab = tab.addListener("tabPress" as never, close as never);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!navigation.isFocused()) return false;
      close();
      return true;
    });
    return () => {
      stopTab();
      back.remove();
    };
  }, [isOpen, navigation, onOpenChange]);

  return [isOpen, onOpenChange] as const;
}
