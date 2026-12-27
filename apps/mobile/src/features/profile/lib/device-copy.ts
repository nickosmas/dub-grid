import { Platform, Share } from "react-native";

export const APP_LOCK_DESCRIPTION =
  "Require biometric identification or your passcode each time you open the app.";

/** Apple Calendar's subscribe link opens only on iOS. */
export const CAN_OPEN_APPLE_CALENDAR = Platform.OS === "ios";

/** Shares a link: iOS shares the URL, Android's share sheet needs it as text. */
export async function shareLink(url: string): Promise<void> {
  await Share.share({ url, message: Platform.OS === "android" ? url : undefined });
}
