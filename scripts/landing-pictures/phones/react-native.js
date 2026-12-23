// react-native-web, answering as an iPhone.
import { createContext, createElement, forwardRef } from "react";
import { Platform as WebPlatform, ScrollView as WebScrollView } from "react-native-web";

export * from "react-native-web";
export const Platform = {
  ...WebPlatform,
  OS: "ios",
  Version: "26.0",
  isPad: false,
  select: (options) => options.ios ?? options.native ?? options.default,
};
/** Says which view was laid out, as iOS does: what floats at a page's foot is placed by it. */
export const ScrollView = forwardRef(function ScrollView({ onLayout, ...props }, ref) {
  const measured = (event) => {
    const box = event.nativeEvent.target.getBoundingClientRect();
    const currentTarget = {
      measureInWindow: (callback) => callback(box.x, box.y, box.width, box.height),
    };
    onLayout({ ...event, currentTarget });
  };
  return createElement(WebScrollView, { ...props, ref, onLayout: onLayout && measured });
});
export const unstable_TextAncestorContext = createContext(false);
export const PlatformColor = (color) => color;
export const DynamicColorIOS = ({ light }) => light;
export const TurboModuleRegistry = { get: () => null };
export const ActionSheetIOS = {};
export const Settings = {};
export const ToastAndroid = {};
export const InputAccessoryView = () => null;
export const requireNativeComponent = () => () => null;
