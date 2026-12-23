// react-native-web, answering as an iPhone.
import { createContext } from "react";
import { Platform as WebPlatform } from "react-native-web";

export * from "react-native-web";
export const Platform = {
  ...WebPlatform,
  OS: "ios",
  Version: "26.0",
  isPad: false,
  select: (options) => options.ios ?? options.native ?? options.default,
};
export const unstable_TextAncestorContext = createContext(false);
export const PlatformColor = (color) => color;
export const DynamicColorIOS = ({ light }) => light;
export const TurboModuleRegistry = { get: () => null };
export const ActionSheetIOS = {};
export const Settings = {};
export const ToastAndroid = {};
export const InputAccessoryView = () => null;
export const requireNativeComponent = () => () => null;
