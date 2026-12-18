import { Platform } from "react-native";

export type PreviewDeviceKind = "iphone" | "android";

/** How the tour's phone frame is drawn: the phone it runs on, so nobody sees someone else's phone. */
export interface PreviewDeviceChrome {
  kind: PreviewDeviceKind;
  /** Corner radii as shares of the frame's width. */
  frameRadius: number;
  screenRadius: number;
  statusBarHeight: number;
  /** Where Home's top starts, under the status bar. */
  homeTop: number;
  /** Apple's marketing hour on an iPhone; any other on Android. */
  time: string;
}

export const PREVIEW_DEVICES: Record<PreviewDeviceKind, PreviewDeviceChrome> = {
  iphone: {
    kind: "iphone",
    frameRadius: 0.165,
    screenRadius: 0.14,
    statusBarHeight: 54,
    homeTop: 58,
    time: "9:41",
  },
  android: {
    kind: "android",
    frameRadius: 0.11,
    screenRadius: 0.085,
    statusBarHeight: 44,
    homeTop: 48,
    time: "9:30",
  },
};

export function getPreviewDevice(os: string = Platform.OS): PreviewDeviceChrome {
  return os === "android" ? PREVIEW_DEVICES.android : PREVIEW_DEVICES.iphone;
}
